# Technical Specification: Year in review

- **Functional Specification:** [functional-spec.md](./functional-spec.md)
- **Status:** Draft
- **Author(s):** Nail Badiullin (with AI assistance: prisma-database, aws-lambda-backend, tanstack-fullstack, react-frontend specialists)

`S/` = `savepoint-tanstack/`. Choices not yet confirmed by the owner are marked **Assumption:**.

---

## 1. High-Level Technical Approach

The year in review is a **read model computed from data the app already stores**, plus **one new history source (Steam)** and **one frozen snapshot per closed year**.

- **While the year is open (December):**
  - Each page open computes the recap live with a pure builder, fed by about 10 range queries over the person's own rows.
  - Nothing is written except "first opened" and the game of the year.
- **At year end:** the recap is **closed once**, by a scheduled sweep (EventBridge Scheduler → SQS → Lambda, Jan 1–3) or on first read, whichever comes first. Closing writes a versioned `jsonb` snapshot that copies everything the page shows, so later edits, deletes and removals never reach it (§2.10). See §2.6.
- **Steam:**
  - Gather, the existing spec 030 Lambda, now records per-sync playtime **deltas** and **last-played dates** in the same transaction that upserts `ImportedGame`.
  - A new best-effort achievements queue and Lambda reads unlock dates for games played since the last sync.
- **Time zone:** a `tz` cookie (IANA name) lets SSR know the person's local day and year bounds. Postgres does all bucketing with `AT TIME ZONE`.
- **Routes and UI:**
  - A new owner-only route, `/u/$username/year-in-review/$year`, under `_authed`.
  - A Home card and link, and a Profile link.
  - A new `widgets/year-review-page` that renders the content type.
  - Login gains a validated `?redirect=` return-to.

Affected systems:
- Prisma schema: 5 new tables (`YearReview`, `SteamPlaytimeDelta`, `SteamLastPlayed`, `SteamAchievementUnlock`, `SteamAchievementProbe`) and 4 new columns (`ImportJob.playHistoryRecordedAt`, `ImportJob.achievementsReadable`, `user.timeZone`, `user.generatedHandle`).
- Storefront-sync gather worker.
- Spec 030 infra stack: two queues with DLQs (achievements, year-review close), two Lambdas, and one EventBridge Scheduler schedule.
- Dashboard, profile and login routes.
- Product documents.

---

## 2. Proposed Solution & Implementation Plan (The "How")

### 2.1 Data model

All additive. New tables FK only to `user` (`onDelete: Cascade`). Nothing references `Game`, `LibraryItem` or `JournalEntry`, so a closed recap survives their deletion. Raw-SQL CHECKs are appended to the migration by hand (FOOT-GUNS #12 pattern; add a FOOT-GUNS entry; verify with `prisma migrate diff` that nothing drifts).

**`YearReview`** (one row per user and year; created lazily on first open, game-of-the-year pick, or close)

| Column | Type | Notes |
|---|---|---|
| id | String cuid | |
| userId | FK user, Cascade | |
| year | Int | |
| status | enum `YearReviewStatus { OPEN, CLOSED }`, default OPEN | |
| timeZone | String | IANA tz used for the last compute; frozen at close |
| content | Json? (jsonb) | NULL while OPEN; written once at close |
| firstOpenedAt | DateTime? | set with `WHERE firstOpenedAt IS NULL` |
| closedAt | DateTime? | |
| closeSource | enum `YearReviewCloseSource { SCHEDULED, READ }`? | for diagnosing drift |
| gotyKey | String? | `lib:<gameId>` or `steam:<appid>`; key into `content.games`; editable after close |
| createdAt / updatedAt | DateTime | |

- Constraints: `UNIQUE(userId, year)`, which is the only index needed.
- CHECKs:
  - `(status='CLOSED') = (closedAt IS NOT NULL)`
  - `(status='CLOSED') = (content IS NOT NULL)`
  - `content IS NULL OR (jsonb_typeof(content)='object' AND content ? 'v')`
- Privacy rule:
  - Every list, Home and Profile query `select`s around `content`, because the blob holds private note text.
  - An integration test asserts that profile and activity reads never load it.

**`SteamPlaytimeDelta`** (one row per game whose Steam all-time minutes increased between two recorded syncs)

| Column | Type | Notes |
|---|---|---|
| id, userId (Cascade) | | |
| storefrontGameId | String | Steam appid, same as `ImportedGame` |
| minutes | Int | CHECK `minutes > 0` |
| recordedAt | DateTime default now() | the sync date the hours count toward (§2.9) |

- Index: `(userId, recordedAt)`.
- No unique key, on purpose. Idempotency comes from the transaction (§2.4).

**`SteamLastPlayed`** (every distinct last-played date Continue? has observed)

| Column | Type | Notes |
|---|---|---|
| id, userId (Cascade), storefrontGameId | | |
| playedAt | DateTime | from `rtime_last_played` |
| createdAt | DateTime default now() | when it was recorded; used for the closed-year cut-off |

- `UNIQUE(userId, storefrontGameId, playedAt)`, written with `ON CONFLICT DO NOTHING`.
- Index: `(userId, playedAt)`.
- Only stored when `playedAt >= 2025-12-31 00:00 UTC`, a floor that covers every time zone.

**`SteamAchievementUnlock`**

| Column | Type | Notes |
|---|---|---|
| id, userId (Cascade), storefrontGameId, apiName | | |
| unlockedAt | DateTime | from `unlocktime` |
| createdAt | DateTime default now() | recorded-at, for the closed-year cut-off |

- `UNIQUE(userId, storefrontGameId, apiName)`, written with `ON CONFLICT DO NOTHING`.
- Index: `(userId, unlockedAt)`.
- Same floor as `SteamLastPlayed`.

**`SteamAchievementProbe`**: a negative cache for games with no stats, so each sync doesn't spend calls on them.
- Columns: `(userId, storefrontGameId)` unique, `hasStats Bool`, `checkedAt`.
- A `hasStats=false` row is re-checked after 90 days.

**Columns on existing tables**

| Table.column | Type | Purpose |
|---|---|---|
| `ImportJob.playHistoryRecordedAt` | DateTime? | Marks a sync that recorded Steam history. "A previous recorded sync exists" means an earlier STEAM job of the same `storefrontAccountId` with this set. It survives a disconnect, because jobs are kept (`disconnect-steam.worker.ts:19-22`). |
| `ImportJob.achievementsReadable` | Boolean? | Set by the achievements worker. `false` when Steam answers "profile is not public" for game stats. |
| `user.timeZone` | String? | The last validated IANA tz reported by the cookie. Used by the close sweep, which runs with no request and so has no cookie. |
| `user.generatedHandle` | String, `@unique`, `@default(dbgenerated("gen_random_uuid()::text"))` | A stored identifier for the recap address when the person has no username (`username` is nullable, `schema.prisma:61`). The DB default fills existing rows in the migration and any row Better Auth creates, so there is no backfill script or app-side generation. It is never shown once a username exists. |

### 2.2 Content type (the snapshot and the live view share one shape)

- **Where it lives:** `S/src/entities/year-review/model/year-review-content.ts`. It is a Zod `z.discriminatedUnion("v", [contentV1])` plus the inferred `YearReviewContentV1`.
- **Validation:** content is parsed before write (to catch builder bugs) and on every read.
  - An unknown `v` throws an `AppError`, rendered by the route's `errorComponent`.
  - Closed rows are never migrated. Old versions are upcast at read time.
- **Blocks in V1:**
  - `v`, `year`, `timeZone`, `eveningMinutes`: frozen inputs, so evenings labels never change after close.
  - Flags: `steamConnected`, `achievementsPrivate`, `isOpen`.
  - `games`: a map keyed `lib:<gameId>` or `steam:<appid>` → `{ kind, title, slug?, coverImageId?, tint: {hue, chroma} | null }`.
  - `numbers`: raw counts and minutes, not formatted strings.
  - `months[]`: `{ month: 1..12, rows[] }`. Each row is `{ gameKey, parts[], notes[] }`:
    - `parts` is an ordered list of tagged items: started, sessions, steamMinutes, steamPlayed, achievements, done(ending), carriedFrom(year).
    - `notes` hold the full note text plus `localDay "YYYY-MM-DD"` for the date.
  - `highlights`: `{ first, last, mostEvenings, stayedNotes[] }`.
  - `carried`: `{ lead?, playing[], upNext[] }`, as game keys.
  - `gotyCandidates`: game keys in order of first activity.
- **Size:** at most a few hundred KB, which is fine in TOAST.

### 2.3 Facts query and builder

- **`S/src/entities/year-review/api/load-year-facts.server.ts`**: about 10 range queries over one user's rows, run with `Promise.all` on page open. At close they run inside one `$transaction({ isolationLevel: RepeatableRead })` so the snapshot is consistent.
  - All year bounds and month bucketing happen in Postgres:
    - `Ys = make_timestamptz(Y,1,1,0,0,0,$tz) AT TIME ZONE 'UTC'`, and likewise `Ye` for Y+1.
    - Month = `EXTRACT(MONTH FROM (col AT TIME ZONE 'UTC') AT TIME ZONE $tz)`.
    - Columns are naive UTC `timestamp(3)`, so the comparisons stay index-friendly.
    - The tz is validated in JS first (`new Intl.DateTimeFormat(…, {timeZone})` in try/catch; UTC fallback) and passed as a bind parameter.
  - The query returns `localMonth` and `localDay` with each row, so the builder does no time-zone math.

| Fact | Predicate (user U, `[Ys, Ye)`) |
|---|---|
| Plays overlapping the year (incl. carried over) | `Playthrough` ⋈ `LibraryItem` where `li.userId=U`, `startedAt < Ye`, `(finishedAt IS NULL OR finishedAt >= Ys)` |
| Started | Plays with `startedAt` in the year. Count distinct library items. Month = local month of `startedAt`. |
| Carried over | Overlapping plays with `startedAt < Ys`. Shown in January only. |
| Done in the year | `status='DONE'` and `statusChangedAt` in the year. Done month = month of `statusChangedAt`. `doneOutcome` is read for the row label only and **never aggregated** (`features/done-follow-up/CLAUDE.md:22`). |
| Notes and sessions | `JournalEntry` with `userId=U` and `createdAt` in the year. Session = `playedMinutes > 0`; "what stayed with you" = `prompt='STAYED'`. Uses the index at `schema.prisma:206`. |
| Playing + Up Next | Reuse the Home entity queries and `orderContinueGames` (`features/dashboard/api/get-dashboard-page-data.worker.ts:40-63`), lifted to an entity or shared model, so the closing question matches the Home question. |
| Steam deltas | `SteamPlaytimeDelta` with `recordedAt` in the year, grouped by appid and local month |
| Steam played | `SteamLastPlayed` with `playedAt` in the year **and** `createdAt < Ye` (the closed-year cut-off, §2.9) |
| Achievements | `SteamAchievementUnlock` with `unlockedAt` in the year **and** `createdAt < Ye` |
| Steam included | OPEN only: `user.steamId64 IS NOT NULL` (a disconnect hides Steam in the open recap; closed content keeps it) |
| Achievements private | The latest STEAM `ImportJob` in the year with `achievementsReadable = false` |
| Library vs off-library | Map appid → `ImportedGame` (live partial unique index, `upsert-imported-games-batch.server.ts:16-22`). If `gameId` is set and a `LibraryItem` exists, it merges into the library row; otherwise it is an "on Steam" row. Dismissed (`IGNORED`) imported games still count. |

- **`S/src/entities/year-review/model/build-year-review.ts`**:
  - Signature: `buildYearReview(facts, { year, timeZone, eveningMinutes, asOf }) → YearReviewContentV1`. It is pure, so most functional acceptance criteria are covered by unit tests here.
  - It implements:
    - activity ordering, first and last game, and Most evenings (ties → earlier first activity), exported as `rankMostEvenings` so the Home tint uses the same code;
    - busiest month (ties → earlier);
    - month row parts in spec order;
    - the "Still playing from …" rows;
    - up to 3 "what stayed with you" notes;
    - figures dropped when zero;
    - game-of-the-year candidates.
- **`S/src/entities/year-review/model/availability.ts`**:
  - Signature: `resolveYearReviewAvailability({ year, now, timeZone, accountCreatedAt }) → "OPEN" | "CLOSED" | "UNAVAILABLE"`.
  - Rules:
    - UNAVAILABLE for a year before 2026, a future year, the current year before local Dec 1, or an account created at or after the local end of that year (a December 15 signup gets that year's recap).
    - CLOSED once the local year has passed.
  - One function feeds the page, Home and Profile, so they cannot disagree.
- **Evenings:**
  - Add `formatEveningsPlayed(minutes, eveningMinutes)` to `S/src/shared/lib/evenings.ts`, using `floor((2m + e) / (2e))`.
  - It returns "Less than an evening" for 0, "One evening" for 1, and "About N evenings" otherwise.
  - The existing `formatEvenings` stays unchanged, because its callers rely on its minimum of 1.
  - The `DEFAULT_EVENING_MINUTES` constant, duplicated in three places, is consolidated.

### 2.4 Steam history (gather, spec 030 Lambda)

- **New entity function** `recordSteamSync` (`S/src/entities/imported-game/api/record-steam-sync.server.ts`). It replaces the direct `upsertImportedGamesBatch` call at `features/storefront-sync/api/gather.worker.ts:56-60`.
- **Transaction.** `recordSteamSync` runs one `prisma.$transaction` (timeout 60 s) with these steps, in order:
  1. `pg_advisory_xact_lock(hashtext('steam-sync:' || userId))`.
  2. Pre-select the baseline `(storefrontGameId, playtime, lastPlayedAt)` from live `ImportedGame` rows.
  3. Run the pure `computeSteamHistory(baseline, incoming, hasPriorRecordedSync)` (rules below).
  4. Insert the delta rows, then the last-played rows (`unnest` arrays, chunks of 500).
  5. Run the existing upsert as an `…InTx` variant.
  6. Set `ImportJob.playHistoryRecordedAt`.
- **Delta rules.** `computeSteamHistory` applies the first matching row:

  | Case | Delta | Last-played |
  |---|---|---|
  | No earlier recorded sync for this Steam account (the first after release, or a changed `storefrontAccountId`) | none | record every `playedAt` that is at or after the floor |
  | Game in the baseline | `max(0, new − old)`; a decrease moves the baseline and records nothing | record if changed |
  | Game not in the baseline (new purchase) | full `playtime` | record |
- **Why the transaction makes this idempotent.** On an SQS redelivery the baseline either:
  - did not move, because the first attempt rolled back, so the delta is recomputed the same way; or
  - did move, so the delta is 0 or only the true new increase.

  A per-job unique key would silently drop a legitimate second increase, so there isn't one. The advisory lock covers a rare concurrent duplicate delivery.
- **Legacy writer.** Delete `importSteamLibraryFn` and its worker (`features/steam-import/api/import-steam-library{,.worker}.ts`), plus its barrel exports, test mocks and `test/integration/import-steam-library.integration.test.ts`. It is the only other `ImportedGame` writer, the UI does not use it, and it would swallow deltas silently.
- **Gather budget.** About 3 extra statements per 500 games; well inside 120 s.

### 2.5 Steam achievements (new best-effort stage)

- **Queue and Lambda.**
  - A new SQS queue `steam-achievements-q` with a DLQ and a new Lambda `steam-achievements`.
  - The Lambda runs with `maximum_concurrency` 1 and batch size 1.
  - It is defined in `infra/stacks/storefront-sync/modules/pipeline/`, with the same conventions as gather and enrich: stub zip, `ignore_source_code_hash`, OIDC deploy, 7-day log group, `ReportBatchItemFailures`.
  - Gather's role gets `sqs:SendMessage` on the new queue.
  - A separate queue (owner decision) rather than a message type on `enrich-q`, which would turn the `messages.ts` schemas into a union and share enrich's concurrency.
- **Message.** Defined in `features/storefront-sync/model/messages.ts`: `{ v:1, jobId, chunkIndex, appIds: string[≤40] }`. The worker reads `userId` and `steamId64` from the job and user; `steamId64` is never put in a message or a log.
- **Which games.** Gather enqueues achievement chunks after the history transaction commits. The list is:
  - games with a delta this sync, plus, on the first recorded sync, games whose last-played date is in the current year;
  - minus games with a `SteamAchievementProbe.hasStats=false` row younger than 90 days.

  Capped at 300 games per sync, highest delta first.
- **Steam client.** A new leaf `S/src/shared/api/steam/achievements-fetch.ts`:
  - calls `ISteamUserStats/GetPlayerAchievements/v1?appid=…`;
  - validates the response with Zod (`playerstats.success`, `error?`, `achievements?[{apiname, achieved, unlocktime}]`);
  - treats an item as unlocked when `achieved===1 && unlocktime>0`.
- **Responses:**
  - "No stats" (400 / `success:false`) → write the probe row `hasStats=false`.
  - "Profile is not public" (403) → `ImportJob.achievementsReadable=false`, and stop the rest of this sync's chunks.
  - 429 / 5xx → retryable through `batchItemFailures`, using the existing typed errors in `shared/api/steam/errors.ts`.
- **Pacer.** Move `createPacer` from `shared/api/igdb/pacer.ts` to a leaf `shared/lib/pacer.ts`, so no web env is imported. Pace at about 200 ms per call (≤ 5 req/s with concurrency 1). Steam's key limit is 100,000 calls a day, so this budget is about 300 calls per sync.
- **ImportJob.** Achievements **do not** count toward `ImportJob` completion (`totalChunks` / `doneChunkIndexes` / FOOT-GUNS #12 CHECKs). The job finishes as it does today.

### 2.6 Lifecycle: open, close, freeze (§2.10)

- **OPEN** (local Dec 1–31):
  - The page loader live-computes and writes nothing.
  - `content` stays NULL; a row exists only once opened or once a game of the year is picked.
- **Close** is done by one idempotent unit, `closeYearReview(userId, year, source)` in `S/src/entities/year-review/api/close-year-review.server.ts`:
  1. Refuse unless `now ≥ Ye(tz)`.
  2. Run a RepeatableRead facts snapshot, bounded by `asOf = Ye`, so dated facts don't depend on when the close runs.
  3. Build and validate the content.
  4. Compare-and-set: insert the row if missing, then update with `WHERE status='OPEN'`.
  5. Drop a game-of-the-year key that is not in the content.

  If two closes race, the loser re-reads the winner's content. ~~The tz used is `user.timeZone`, else the cookie, else UTC.~~ The tz used is the request's device zone (cookie), else `user.timeZone`, else UTC, the same order every other recap surface uses (`resolveRecapTimeZone`).
- **Trigger: scheduled sweep** (owner decision; it amends ADR-008's no-scheduler stance, so it gets a new ADR):
  - **Schedule.** An EventBridge Scheduler schedule, `cron(0 14 1-3 1 ? *)` in UTC. Jan 1 14:00 UTC is after midnight in every time zone, including UTC−12. The Jan 2 and Jan 3 runs are catch-ups, and they're cheap because the sweep is idempotent.
    - It targets a new SQS queue `year-review-close-q` (with a DLQ), sending a static message `{ v:1, kind:"sweep" }`.
    - The year is derived in the Lambda as the current UTC year − 1, because a Scheduler payload is static.
  - **Lambda.** `S/src/lambdas/year-review-close/` handles two message kinds:
    - `sweep { year, cursor? }`: keyset-page **every eligible user** with no CLOSED row for the year. Eligible means `createdAt` before Jan 1 of year+1 at 14:00 UTC, which a per-user tz check then refines. The page is ordered by `id` with a limit of 200. It enqueues one `close { userId, year }` per user (`SendMessageBatch`, groups of 10), then enqueues the next `sweep` with the cursor.
      - Users who never opened anything are included. Without them, the §2.10 criteria would fail for anyone who edits before ever opening the recap.
    - `close { userId, year }`: calls `closeYearReview(userId, year, "SCHEDULED")`, which is a no-op when the row is already closed.
  - **Settings.** Batch size 1, `maximum_concurrency` 2 to protect Neon connections, and `ReportBatchItemFailures`.
  - **Same conventions as spec 030.** Stub zip, `ignore_source_code_hash`, OIDC deploy, 7-day log group, `env.core.ts` only, and listed in `build-lambdas.mjs` `functionNames` with the bundle smoke check. The close graph (`entities/year-review/api/*.server.ts` + `model/*`) imports only Prisma and `@env`, never `@tanstack/*`, `getRequest` or auth.
- **Trigger: close-on-read** (fallback). If a past year is read with no CLOSED row (the sweep is late, failed into the DLQ, or the person is east of UTC and opens it on Jan 1 before 14:00 UTC), the page fn closes it first. This is a write inside a GET, but it is idempotent and first-writer-wins, like the ADR-008 compare-and-set.
- **Accepted drift.** Dated facts are exact, because they are bounded by `Ye` and by `createdAt < Ye`. State facts (statuses, endings, Playing, Up Next, note edits and deletes, library removals, evening length) are captured at close time, not at local midnight. A change made between the person's local midnight and the close lands in the closed recap.
  - The gap is at most about 28 h (UTC+14) and about 2 h (UTC−12), unless the person opens the recap earlier, in which case close-on-read freezes it then.
  - The owner accepted this when choosing the sweep. Changes after the close never reach the recap.

### 2.7 Time zone

- **Cookie writer.** A `TimeZoneCookie` effect in `RootShell` writes `tz=<IANA>; Path=/; Max-Age=31536000; SameSite=Lax`.
- **Server side:**
  - `shared/lib/time-zone.ts` holds the pure validate and parse.
  - `shared/api/get-request-time-zone.ts` reads the cookie via `getRequest()` (not `.server.ts`, the same pattern as `require-user-id.ts`).
  - An invalid value falls back to `"UTC"`.
- **Reconcile.** The page fn returns the `timeZone` it used. On mount, the client compares it with `Intl.DateTimeFormat().resolvedOptions().timeZone`. On a mismatch it rewrites the cookie and calls `router.invalidate()` once. The validated tz is persisted to `user.timeZone` when it changes.
- **Missing cookie on a first deep link.** The page fn returns `{ kind: "needs-time-zone" }`. The page shows a skeleton until the cookie is written, then invalidates. It never guesses UTC near a year boundary.

### 2.8 Routes and server functions

| Item | Path | Contract |
|---|---|---|
| Page route | `S/src/routes/_authed/u.$username.year-in-review.$year.tsx` (full path `/u/$username/year-in-review/$year`) | The loader calls `getYearReviewPageDataFn`. NOT_FOUND → `throw notFound()` (root `NotFoundPage`, no route-level override). `year` stays a string param, validated in the worker. A `{ kind:"canonical", handle }` result → `throw redirect()` to the same year under that handle. |
| `getYearReviewPageDataFn` | `features/view-year-review/api/get-year-review-page-data{,.worker}.ts` | **GET**. Input `{ handle, year }`, where `handle` is the `$username` segment. `requireUserId()` and `getRequestTimeZone()` are called inside. Output: `{ kind:"needs-time-zone" }`, `{ kind:"canonical", handle }`, or `{ kind:"ready", state:"OPEN"\|"CLOSED", timeZone, content, gotyKey, listedYears:number[], handle }`. **Owner gate** in the entity: it loads the **viewer** and matches the segment against the viewer's own `usernameNormalized` or `generatedHandle`. A mismatch, or UNAVAILABLE, throws `NotFoundError` (anti-enumeration: B at A's address = a made-up address). If the segment is the generated handle but the viewer now has a username, it returns `canonical`, so old links move to the username address. |
| Recap handle | `entities/year-review/model/recap-handle.ts` | `recapHandle({ username, generatedHandle }) = username ?? generatedHandle`. Every link (Home, Profile, year switcher) uses it, so the address switches to the username as soon as one is set. |
| `markYearReviewOpenedFn` | `features/view-year-review/api/mark-year-review-opened{,.worker}.ts` | **POST**. Input `{ year }`. Upserts the row; sets `firstOpenedAt` if null. Called from a client mount effect, not the loader, because preload (`defaultPreload:"intent"`, `router.tsx:21`) must not count as an open. The Home link sets `preload={false}`. |
| `setGameOfTheYearFn` / `clearGameOfTheYearFn` | `features/set-game-of-the-year/api/*` | **POST**. Input `{ year, gameKey }` / `{ year }`. The key must be in the candidates: live facts while OPEN, `content.gotyCandidates` once CLOSED. Allowed after close (the only exception to the freeze). The UI uses `useMutationAction` → `router.invalidate()`. |
| Dashboard slice | `features/dashboard/api/get-dashboard-page-data.worker.ts` (one more `Promise.all` item) | `yearReview: { year, handle, opened, tint } \| null`. Non-null only when availability is OPEN for the local year. The tint comes from `rankMostEvenings` over live facts, computed only while the recap has not been opened. |
| Profile slice | `features/profile-overview/api/get-public-profile-page-data.worker.ts` | `yearReviewYears: number[] \| null` and `yearReviewHandle`. Non-null only for the owner. Lists closed years since 2026 in which the account existed before the year ended, plus the current year if it has been opened. No row required, so a never-opened past year is still listed. A profile is only reachable by username, so here the handle is always the username. |
| Return-to | `routes/_authed.tsx`, `routes/login.tsx`, `features/auth-*/ui/*` | `_authed` redirects to `/login?redirect=<location.href>`. Login gets `validateSearch` for the param. A new `shared/lib/safe-redirect.ts` `toSafeRedirect()` accepts only same-origin paths: it rejects `//`, `\`, schemes, control characters and `/login`. The signed-in branch of login redirects to the safe target, else `/dashboard`. Both sign-in buttons take a `callbackURL` prop (today hard-coded `"/profile"` at `email-sign-in-form.tsx:41` and `cognito-sign-in-button.tsx:8`). |

- **No username:** the Home card links to `/u/<generatedHandle>/year-in-review/<year>`. Once the person sets a username, links use it and the old address redirects (owner decision). The generated handle never appears on the public `/u/$username` profile route: that route looks people up by username only (`get-public-profile.server.ts:32`), so `/u/<generatedHandle>` stays "Page not found".

### 2.9 UI components (FSD)

- **`widgets/year-review-page/ui/`**: presentational and props-only; one component per file with `.type.ts` and `index.ts`.

| Component | Responsibility |
|---|---|
| `YearReviewPage` | Section order (§2.4 of the functional spec); a single `<h1>`. Each section is `<section aria-labelledby>` with an `<h2>`. |
| `RecapOpening` | Large year, `<CoverTint variant="header">` (tint `null` → plain). |
| `YearSwitcher` | `<nav aria-label="Years">` of `<Link>`s with `aria-current`. Not `SegmentedControl` (that is tabs). Hidden with fewer than 2 years. |
| `NumbersGrid` | `<dl>`, `grid-cols-2` on phone. Labels come from the entity formatters. |
| `MonthSection` / `MonthGameRow` | `<h3>` month name. Each row has `CoverTint variant="panel"`, `GameCover size="xs"`, and a title that is a link (library game) or text with "on Steam". Parts are joined like `ContextLine` in `continue-panel.tsx`. |
| `ClampedNote` | `line-clamp-3`, `whitespace-pre-wrap`. Measures `scrollHeight > clientHeight`. **Read more** is a `<button aria-expanded>` with no height animation. |
| `HighlightCard`, `StayedWithYouList` | Highlights on cover tints. |
| `ContinueIntoNextYear` | Open: question panel. Closed: "Carried into" covers row. |
| `CountedNote`, `EmptyYear` | Built from content flags; `EmptyYear` reuses `EmptyState`. |

- **Design reference: [`design-handoff/README.md`](./design-handoff/README.md).** It is the visual source of truth for every UI task in this spec. Read it, and the artboard named below for each component, before building. The artboards are rebuilt with the repo's primitives, never ported.

| Surface / component | Artboard (`design-handoff/canvas/`) |
|---|---|
| `YearReviewPage` (phone), all sections in order, `ClampedNote` Read more / Show less | `Main.dc.html` |
| `YearReviewPage` desktop layout: max-width 1080, numbers in an auto-fit grid, months as a label column + two-column rows, full-width game-of-the-year card, other highlights in 3 columns, Continue as a wide band | `Desktop.dc.html` |
| Home card, Home one-line link, Profile "Year in review" row | `Entry.dc.html` |
| `EmptyYear` (open and closed), `YearSwitcher` pills, game-of-the-year Pick → sheet → Change/Remove, closed ending ("Carried into", counted note with the private-achievements line) | `States.dc.html` |

- **Design additions adopted** (the handoff README lists them as beyond the spec):
  - "Show less" after Read more.
  - An "Only you" pill on the Profile row.
  - "Busiest month" laid out as label over value.
  - "Playing" / "Up Next" captions under the closing-section covers.
- **Handoff findings still open for the owner** (not built unless decided):
  - Fix the Home card's tint at first view instead of letting it follow Most evenings through December.
  - A library link in the empty open year.
  - The game-of-the-year-after-close state is not drawn until §2.12 is decided.

- **`features/set-game-of-the-year/ui/game-of-the-year-card`** + picker:
  - The picker uses `ResponsiveModal`: a Dialog on desktop and a Sheet on phone, the same as `done-follow-up`.
  - It is a list of buttons (cover + title); the current pick has `aria-pressed`. Tapping saves.
  - The widget receives it through a slot prop, because widgets can't depend on sibling features in both directions.
- **Home:**
  - `features/view-year-review/ui/year-review-home-entry` has two variants: the card (title, **Open**, tint) and a one-line link.
  - It is mounted in `widgets/dashboard-page/ui/dashboard-page/dashboard-page.tsx` between the `PageHeader` block and `<ContinuePanel>`.
- **Profile:** an owner-only **Year in review** link in `widgets/profile-overview/ui/profile-overview/profile-overview.tsx`. It goes on its own row under the owner actions (`:227-257`), because three `flex-1` buttons don't fit at 360 px. It gets a new prop `latestYearReviewYear`.
- **Formatting and layout rules:**
  - `formatHours` (`date.ts:131`) for hours.
  - Note dates use `formatCalendarDay(localDay)` (`date.ts:184`, UTC `Intl`, so SSR and the client agree).
  - A static `MONTH_NAMES` array.
  - A shared `formatCount` replaces inline plurals.
  - Body text uses `text-base md:text-sm` (the 15 px phone floor).
  - Tap targets are at least 44 px (`min-h-11`).
  - No `animate-in`.
  - Off-library Steam rows: `GameCover src={null}` with `name=""` (same as `coming-soon.tsx:32-33`), and the tint is `null`.
- **Contrast:** extend `S/src/shared/ui/contrast.test.ts` with `foreground` / `muted-foreground` / `--tint-ink` on `--tint-wash` and `--tint-deep`, across a hue sweep, in both themes. Text sits on `--tint-wash`; `--tint-deep` is decorative only unless the test proves otherwise.

### 2.10 Product documents

- `context/product/product-definition.md`:
  - The anti-metric line (`:37`) and the non-goal "year-in-review counters" (`:87`) gain "except in the person's own, private year in review".
  - The "Not a competition" principle (`:57`) is unchanged; there are no comparisons.
- `context/product/roadmap.md`: tick the archived "Year-in-Review / Wrapped" entry (`:159`) with a note pointing to spec 033 (ticked, not deleted).
- `context/product/architecture.md`:
  - New ADR-010: the year-review freeze uses an EventBridge Scheduler sweep plus close-on-read. It amends ADR-008's "no scheduler" stance for this one yearly job, and records why close-on-write was not chosen.
  - §3: the new tables, `user.generatedHandle` and the `tz` cookie.
  - §4/§5: the achievements and year-review-close queues and Lambdas, and the schedule.
  - §6: the new log groups.
- `context/spec/033-year-in-review/functional-spec.md` §2.0: eligibility is now "account existed before the year ended" (already edited 2026-12-07).

### 2.11 Delivery order (for `/awos:tasks`)

1. Schema + migration + factories.
2. Pure builder + availability + formatters (the bulk of the acceptance criteria as unit tests).
3. Facts query + `closeYearReview` + close-on-read + integration tests.
4. Time-zone cookie + return-to.
5. Page route + fns + widget.
6. Home + Profile entries.
7. Game of the year.
8. Steam history in gather (+ delete the legacy writer).
9. Achievements queue/Lambda + Terraform (owner applies).
10. Year-review close Lambda + queue + Scheduler schedule + Terraform (owner applies).
11. Product docs + architecture.
12. Design review (phone/desktop, Light/Dark) with `review-fixtures.sql`.

---

## 3. Impact and Risk Analysis

### System Dependencies

- **Storefront-sync gather** (spec 030): its write path changes from the plain upsert to `recordSteamSync`. Gather's IAM role gains `SendMessage` to the new queue.
- **Infra stack** `infra/stacks/storefront-sync/`: two queues with DLQs, two Lambdas, two log groups, two event source mappings, and one `aws_scheduler_schedule` with an IAM role allowed to `sqs:SendMessage` to the close queue. `scripts/build-lambdas.mjs:19` `functionNames`, `tsconfig.lambdas.json` and `deploy.yml` need both new functions. EventBridge Scheduler is new to the stack.
- **Dashboard, Profile and Login:** new data slices and the return-to change touch the sign-in of every user.
- **Spec 026 promise:** the done outcome is still never aggregated.
- **Spec 029:** `useDeviceToday` stays as it is.
- **Spec 032 (not started):** it later adds genres; no dependency either way.

### Potential Risks & Mitigations

| Risk | Mitigation |
|---|---|
| State facts changed between local midnight and the close (up to about 28 h) land in the closed recap, a small departure from "frozen at the end of December 31". | Accepted by the owner. Close-on-read narrows the gap for anyone who opens the recap early. Hourly sweeps across Dec 31–Jan 1, filtered by `user.timeZone`, could cut it to about 1 h later if needed. |
| A sweep fails or stalls (Neon outage, DLQ). | Jan 2 and Jan 3 catch-up runs; idempotent close; close-on-read; a DLQ alarm in the existing pattern. |
| Sweep fan-out load on Neon. | Keyset pages of 200, `maximum_concurrency` 2, about 10 indexed queries per user. |
| Leaking whether someone else's generated handle exists. | The owner gate only compares against the viewer's own identifiers. Any other segment is NotFound, the same as a made-up one. |
| Steam delta double-count or loss on SQS redelivery or crash. | One transaction (baseline move + deltas) + advisory lock; no per-job unique key; integration tests for redelivery and mid-transaction failure. |
| Steam lowers `playtime_forever` (idle-time removal, account change). | Negative delta → 0 and the baseline moves; account change = first sync. |
| First recorded sync counts no hours; hours land on the sync date. | Required by the spec (§2.9) and stated in the note on what's counted (§2.11). |
| Achievements rate limits (100k/day per key; 429s below that). | Concurrency 1, 200 ms pacer, a per-sync cap of 300 games, the no-stats cache, and retries through the queue. |
| Time zone at the Dec 31 / Jan 1 boundary (Pacific/Kiritimati, Los Angeles, DST months). | All bucketing in Postgres; a validated tz; the `needs-time-zone` round trip instead of a UTC guess; integration tests at those boundaries. |
| Double `AT TIME ZONE` mistakes. | Integration tests with fixed instants. |
| Private note text in a jsonb blob leaks through another read. | `select`-around rule + an integration test that Profile and Activity never read `content`; owner-only entity gate. |
| Open redirect through `?redirect=`. | `toSafeRedirect` applied on read; unit tests for `//evil`, `/\evil`, `https://`, `javascript:`, encoded slashes. |
| Preload counting as "opened". | Opened is marked in a mount effect; the Home link sets `preload={false}`. |
| The 2026 data clusters (migration days 2026-06-10 / 2026-11-04; Steam "add all" starting Playing at sync time) inflate 2026 "started" and time. | Accepted; covered by the 2026 line in the note on what's counted. |
| Lambda bundle pulling web code into the achievements worker. | Leaf imports only; `env.core.ts`; the existing bundle smoke check. |
| Close cost (about 10 queries + build per user). | Paid once per user per year, off the request path in the sweep. |
| `content` schema evolution. | A `v` discriminator; parse on read; upcast, never migrate closed rows. |

---

## 4. Testing Strategy

- **Unit (Vitest, node):**
  - `buildYearReview` is table-driven per functional acceptance criterion:
    - figures above zero and the "7 done" label, with no finished/let-go numbers;
    - Done twice counts once; moved back to Playing → not done;
    - busiest-month and Most-evenings ties;
    - carried-over January rows; first game skips carry-over;
    - "what stayed with you" newest 3;
    - candidates; empty year (open/closed).
  - `resolveYearReviewAvailability`: before Dec 1, before 2026, future years, a Dec 15 signup (available), a Jan 1 signup (no recap for the year before), Jan 1 in UTC−12/+14.
  - `recapHandle`: with and without a username.
  - `formatEveningsPlayed` boundaries (0 / 52 / 53 min at 105; 210 min; 540 min at 180).
  - `computeSteamHistory` rule table.
  - `toSafeRedirect`.
  - Tz validation.
  - The achievements and year-review-close message Zod schemas.
  - The close Lambda handler: a sweep pages and fans out, then enqueues the next cursor; `close` calls the entity; failures go to `batchItemFailures`.
- **Integration (real Postgres):**
  - The facts query at the Dec 31 23:30 local boundary in `Pacific/Kiritimati` and `America/Los_Angeles`, and at a DST month boundary.
  - Owner gate: another user, a wrong username, another user's generated handle and a made-up value all → NotFound; the viewer's own generated handle → ready, or canonical once a username is set.
  - `closeYearReview`:
    - two concurrent closes give exactly one winner with identical content;
    - an unlock dated Dec 30 2026 and recorded Jan 3 2027 is excluded;
    - after a close, a status change, a note edit and a library removal leave the closed content unchanged (the three §2.10 acceptance criteria).
  - The sweep query selects eligible users with no CLOSED row, including users with no row at all and Dec 15 signups, and skips users created after the year ended.
  - The migration's `generatedHandle` default fills existing users with unique values.
  - `recordSteamSync`: redelivery doesn't double-count; a mid-transaction throw rolls back; first sync records none; a new appid records full time.
  - The achievements worker with extended stubs: ok, no-stats, private, 429.
  - User delete cascades.
  - The CHECK constraints reject bad rows.
  - Profile and Activity never read `content`.
- **Factories:** add `createImportedGame`, `createImportJob` (with `finishedAt` on terminal status), `createSteamPlaytimeDelta`, `createSteamLastPlayed`, `createSteamAchievementUnlock` and `createYearReview` to `S/test/factories/db.ts`. Extend `test/integration/storefront-sync/stubs.ts` with `GetPlayerAchievements`.
- **Component (RTL, user-observable):**
  - the page sections and their absence when empty;
  - **Read more**, with jsdom layout stubs;
  - the year switcher;
  - the game-of-the-year Pick / Change / Remove, Sheet vs Dialog;
  - Continue vs Carried;
  - the counted-note lines;
  - Home card / link / absent;
  - the owner-only Profile link.
- **Contrast:** the `contrast.test.ts` extension (§2.9).
- **Design review:** the reference is the handoff artboards (§2.9 table).
  - New screens in `scripts/design-review/screens.ts`: recap full, empty, picker open, Home card, Profile.
  - Seeded by `context/spec/033-year-in-review/review-fixtures.sql`, which needs a note over 3 lines, a long title, a game without a cover, an off-library Steam row and a tinted Most-evenings game.
  - Run with `--spec 033-year-in-review` at phone 360/390/430 and desktop 1440, in Light and Dark.
- **Migration:** a Neon branch dry-run of `prisma:migrate:deploy`, then CI drift and destructive-operation checks. The migration is additive, but the `NOT NULL` `generatedHandle` column with a volatile default rewrites the `user` table, which is fine at the current row count.

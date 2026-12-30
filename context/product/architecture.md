# System Architecture Overview: SavePoint

> **Migrated to TanStack Start (spec 021, cut over 2026-05).** SavePoint was rebuilt from Next.js 16 (App Router) onto **TanStack Start v1**. The deployed application is `savepoint-tanstack/`; the former `savepoint-app/` (Next.js) is retained briefly as rollback insurance and will be deleted one release cycle after cutover. This document describes the **TanStack Start architecture as deployed**. The migration was user-invisible: same Postgres data, same Better Auth sessions, same URLs. Migration spec: `context/spec/021-migrate-to-tanstack-start/`.

---

## 1. Application & Technology Stack

**Full-Stack Framework:** TanStack Start v1 (`@tanstack/react-start`) on Vite 8 (Rolldown) + **Nitro** server engine

- **Routing:** TanStack Router (file-based) under `savepoint-tanstack/src/routes/`. `$param` for dynamic segments, `_authed/` pathless layout for guarded routes, `routes/api/*` for Web Request handlers. Generated `routeTree.gen.ts` is committed.
- **Server functions:** `createServerFn` for mutations and authed/client-callable reads; route `loader`s for read paths.
- **No RSC.** Every component is client-bundle eligible; data flows via loaders + server fns. There is no `"use cache"` / Server Components model — read-path caching uses TanStack Router's loader `staleTime`/`gcTime` and, where streamed, TanStack Query.
- **React 19 + TypeScript (strict).**

**Frontend Stack:**

- **UI Framework:** React 19 with TypeScript
- **Styling:** Tailwind CSS v4 (`@tailwindcss/vite`)
- **Component Library:** shadcn/ui primitives (style `base-maia`) on Base UI (`@base-ui/react`), ported into `src/shared/ui/`
- **Server state:** TanStack Query (`@tanstack/react-query` + `react-router-ssr-query`) for streamed/client-refetchable surfaces (e.g. game-detail related games via `useSuspenseQuery`); most reads are loader-driven
- **Form Handling:** React Hook Form with Zod validation

**Data Flow Architecture — the "C2" DAL (two layers, throw-on-error):**

The TanStack rewrite deliberately replaced the prior four-layer (handler → use-case → service → repository) architecture and its `Result` wrappers with a **two-layer DAL that throws typed errors**:

```
┌───────────────────────────────────────────────────────────┐
│ routes/  — thin loaders + route components                │
│ - loader reads via a loader-safe createServerFn            │
│ - beforeLoad guards (auth redirects)                       │
│ - errorComponent branches on AppError.code                 │
└───────────────────────────────────────────────────────────┘
                          ↓
┌───────────────────────────────────────────────────────────┐
│ features/<intent>/api/  — createServerFn wrappers          │
│ - .validator(Zod) + re-parse in handler (validate-2x)      │
│ - resolve userId via requireUserId() (throws)              │
│ - delegate to entity queries / a worker (foot-gun #8 split)│
└───────────────────────────────────────────────────────────┘
                          ↓
┌───────────────────────────────────────────────────────────┐
│ entities/<noun>/api/*.server.ts  — domain queries          │
│ - plain async, direct Prisma                               │
│ - throw AppError subclasses on failure                     │
│ - privacy/ownership invariants live HERE                   │
└───────────────────────────────────────────────────────────┘
                          ↓
                 Prisma ORM → PostgreSQL
```

- **No Result wrappers, no service classes, no domain mappers, no handler/use-case/repository split.** Errors throw; routes catch via `errorComponent`.
- **`AppError` catalog (exactly 5):** `NotFoundError`, `ConflictError`, `ValidationError`, `UnauthorizedError`, `UpstreamError`. New subclasses require spec review. Prisma constraint errors are mapped to `AppError` in exactly one place (the entity update query).
- **`.server.ts` is a bundler boundary**, not just a naming tag: TanStack Start's `import-protection` plugin forbids `**/*.server.*` from the client bundle. Entity queries / db / auth are `.server.ts`; `createServerFn` files are **not** (`.server.ts` would break the RPC bridge). Public barrels must not re-export server-only values into client-reachable surfaces.

**Import Aliases:** `@/*` (and `#/*`) → `savepoint-tanstack/src/*`; `@env` → typed env at `savepoint-tanstack/env.ts`. `process.env.*` is read only inside `env.ts`.

---

## 2. Authentication & Authorization

**Authentication Runtime:** Better Auth (`betterAuth({...})` in `savepoint-tanstack/src/shared/lib/auth.server.ts`)

- **Primary identity provider:** AWS Cognito (Google federation), via `socialProviders.cognito`
- **Account linking:** `accountLinking.enabled = true`, `trustedProviders: ["cognito"]` — accounts auto-link on `accountId = <cognito-sub>` (no user fork)
- **Email+password:** enabled only when `AUTH_ENABLE_CREDENTIALS=true` (non-prod / E2E)
- **Route mount:** `routes/api/auth/$.ts` returns `auth.handler(request)` directly (Web Request/Response). `basePath: "/api/auth"`. No `toNextJsHandler`, no `nextCookies()` plugin — TanStack Start passes Better Auth's `Set-Cookie` headers through natively.

**Session Management:**

- DB sessions in the PostgreSQL `session` table (not JWT) via `prismaAdapter`
- Server-side lookup: `getServerUserId(request)` reads the request `Headers` and calls `auth.api.getSession({ headers })` → `string | undefined`
- Auth gates: **`requireUserId()`** in handlers (throws `UnauthorizedError`); route `beforeLoad` guards read `context.user` (resolved once by the root `beforeLoad`, 5-minute `fetchQuery`) and `throw redirect({ to: "/login" })`; raw `getServerUserId` only for anonymous-allowed reads
- Client sign-out: `authClient.signOut()` + `router.invalidate()`

**Cross-app session continuity (cutover):** the migration shares the same `BETTER_AUTH_SECRET`, cookie name/domain, and `session` table as the legacy app, so sessions interoperate and survive cutover with no re-login (verified by the Slice 23 cross-app session audit).

**Authorization principles:**

- All mutations require an authenticated session; `userId` is resolved server-side, never trusted from input
- **Privacy/ownership invariants live on the entity query** — they throw `NotFoundError` for both "missing" and "not yours" (anti-enumeration), so a network-callable `createServerFn` cannot bypass a route-layer gate

---

## 3. Data & Persistence

**Primary Database:** PostgreSQL

- **Production:** Neon (serverless Postgres, pooled + non-pooling URLs)
- **Local:** Docker Compose on `localhost:6432`
- Relational model: users, games (IGDB metadata cache), library items, journal entries, collections, follows, imported (Steam) games, year reviews and Steam play history
- **Release dates (spec 029):** `Game.releaseDate` (`timestamp(3)`, always UTC midnight) is paired with `releaseDatePrecision` (`ReleaseDatePrecision` enum: `DAY | MONTH | QUARTER | YEAR | TBA`; legacy rows are `NULL` = unknown). Vague dates are stored as the **period start** (e.g. Q2 2027 → 1 Apr 2027) and rendered by precision, so the UI never shows more precision than the catalogue knows; TBA stores a `NULL` date. `releaseDateCheckedAt` stamps the last successful catalogue check, and `releaseDateMovedFrom` / `releaseDateMovedAt` hold the previous exact date and when it moved (used for the 14-day "Moved from …" line). Three raw-SQL `CHECK` constraints in the migration guard the invariants: the moved pair is both-or-neither, `TBA` ⇒ `NULL` date, and dates are UTC midnight. Calendar days are compared as `YYYY-MM-DD` strings (the device's local day on the client, the UTC day on the server) — never through local-time getters.

- **Catalogue categories (spec 032):** a game's IGDB genres and themes live in `Genre` / `Theme` (unique `igdbId`, `name` and `slug`) and the links `GameGenre` / `GameTheme` (composite key, `ON DELETE CASCADE` from `Game`). `Game.categoriesFetchedAt` is the marker: it is stamped on every game a write covers, including a game IGDB lists with no genres or themes ("checked, none"), and the taste suggestion ignores games where it is `NULL`, on both the rated and the candidate side. `writeGameCategories` (`entities/game/api`) is the only writer: one transaction per batch that adds the categories the catalogue lacks (`createMany skipDuplicates`), replaces the batch's links and sets the marker. A category whose name or slug already belongs to a legacy `Genre` row under another IGDB id is skipped with a warning. It is fed by existing requests, never by Home: the **game page** stores the genres and themes its details request already returns (`getGameDetails` → `bringGameIn(payload)`); the **Steam match** request (`matchSteamGamesByAppIds`, used by the bulk sync and the single import) carries them too, and `bringGamesIn` stores them for matched games whose marker is `NULL`; **add game** and the other single-game paths end in `ensureGameEnrichment`, whose third step (beside times to beat and cover tint) asks IGDB `/games` for the categories of games with a `NULL` marker, 10 per request; and `pnpm backfill:enrichment` runs `ensureGamesEnrichment` over catalogue games. A failed write logs a warning and leaves the marker `NULL`, so the game is retried on its next view.
- **Suggestion state (spec 032):** Home's "Something else?" shows up to three games from the person's owned Want backlog, one per `SuggestionKind` (`TASTE | FOLLOWED | SHORT`), resolved once per **device day**: the `YYYY-MM-DD` day on the person's own clock. Server rendering has no device day, so the section is not in the Home loader; the client POSTs `getHomeSuggestionsFn` after hydration, and the server accepts only a real date within one day of its UTC day. State is three tables: `SuggestionPick` (key `libraryItemId` + `kind`; `lastShownDay`, `shownAt`; turn order is today's picks first, then least recently shown with never-shown first, then oldest added), `SuggestionDay` (one row per user: the latest `day`, whether the section was shown, and `shownKinds`, the kinds the first visit showed, which a later visit needs because a pick row cascades away with its library item and cannot tell a removed game from a kind that never had one) and `SuggestionSnooze` (key `libraryItemId`; `hiddenUntil`, set by "Not now" to the device day + 14 in SQL date arithmetic). Pick and snooze rows cascade from `LibraryItem` and the day row from `user`; only `SuggestionDay` has a `userId`, and every other query is scoped through `LibraryItem."userId"`. `resolveHomeSuggestions(userId, deviceDay)` runs in one transaction under `pg_advisory_xact_lock(hashtext('home-suggestions:' || userId))`, so two open tabs cannot choose different picks. `today = max(deviceDay, SuggestionDay.day)`, so a device in a western time zone cannot reopen yesterday. The first visit of a day picks per kind in `KIND_ORDER` and writes a pick row only for games it shows (a skipped day or a hidden section uses no turn); the section appears only when a kind other than `SHORT` was picked, otherwise the day is recorded with `sectionShown = false`. Later visits the same day resolve only the kinds in `shownKinds`, so a lead that was hidden, started or queued is replaced and nothing else reshuffles. **Why the snooze is not a `LibraryItem` column:** `LibraryItem.updatedAt` is `@updatedAt` and drives the library's "recently updated" sort and the Home Playing order, so a snooze written there would reorder both.
- **Year in review (spec 033):** a person's own, private recap of a calendar year, one `YearReview` row per user and year (`UNIQUE(userId, year)`, FK to `user` with `ON DELETE CASCADE`, no FK to `Game`, `LibraryItem` or `JournalEntry`, so a closed recap survives their deletion). `status` is `OPEN | CLOSED` (`YearReviewStatus`); while `OPEN`, `content` is `NULL` and the page is computed live from the person's own rows and nothing is stored but `firstOpenedAt` and the game-of-the-year pick (`gotyKey`, editable after close, the one exception to the freeze). Closing writes a versioned `jsonb` snapshot to `content` (`{ v: 1, … }`, copies everything the page shows, including full note text), plus `closedAt`, `closeSource` (`SCHEDULED | READ`, for diagnosing drift) and the IANA `timeZone` used. Four raw-SQL `CHECK`s that Prisma cannot express keep it honest (`CLOSED` ⇔ `closedAt` set ⇔ `content` set, `content` is a jsonb object with a `v` key, and `SteamPlaytimeDelta.minutes > 0`; `FOOT-GUNS.md` #13), and one compare-and-set statement (`UPDATE … WHERE status = 'OPEN'`) is the only writer of `status`, `closedAt` and `content`. **Privacy rule:** because the blob holds private note text, every list, Home and Profile read selects around `content`; only the owner-gated page read loads it.
- **Steam play history (spec 033):** four user-owned tables feed the recap from Steam. `SteamPlaytimeDelta` (minutes added between two recorded syncs, `recordedAt` = the sync date), `SteamLastPlayed` (every distinct last-played date observed, unique per user, game and date) and `SteamAchievementUnlock` (unique per user, game and achievement) are written with deltas and `ON CONFLICT DO NOTHING`; the last two store only dates on or after 2025-12-31 UTC and carry a `createdAt` so a fact recorded after a year ends belongs to no closed year. `SteamAchievementProbe` is a negative cache (a game with no stats is re-checked after 90 days). `ImportJob.playHistoryRecordedAt` marks a sync that recorded history (the first one records no hours) and `ImportJob.achievementsReadable` is `false` when Steam says the profile's game details are private.
- **Time zone (spec 033):** the client writes a `tz` cookie (IANA name, one year, `SameSite=Lax`) from the root shell, and the server reads it through `getRequestTimeZone()` so SSR knows the person's local day and year bounds; an invalid value falls back to UTC, and a first deep link with no cookie answers `needs-time-zone` instead of guessing. The last validated zone is persisted to `user.timeZone`, because the year-end sweep runs with no request and so no cookie. Postgres does all year and month bucketing (`AT TIME ZONE`) so the builder does no time-zone math.
- **Recap handle (spec 033):** the recap lives at `/u/<handle>/year-in-review/<year>`, owner-only. `user.generatedHandle` (`@unique`, database default `gen_random_uuid()::text`, so existing rows and Better Auth creates are filled without a backfill) is the address segment while the person has no username; once a username exists every link uses it and the old address redirects. The handle is never shown on the public `/u/$username` profile, which looks people up by username only.

**ORM Layer:** Prisma

- Generated client outputs into `packages/core/src/generated/prisma/` (gitignored) and is exported by `@continue/core/db`; the app's `prisma:generate` generates it and compiles core, and `build` runs that before `vite build` on a fresh checkout (e.g. Vercel)
- `prisma.config.ts` loads the DB URL from `process.env` (and `.env` locally) — required at config-load even for generate
- **Migration ownership:** `savepoint-tanstack/prisma/migrations/` is the single source of schema changes (the legacy `savepoint-app/` is gone). Migrations are authored with `prisma:migrate` in dev and applied to production by `deploy.yml` (`prisma migrate deploy`) on push to `main`.

**Caching Strategy:**

- **Read-path caching:** TanStack Router loader `staleTime`/`gcTime` (replaces the former Next.js `"use cache"` model) — revisited routes serve cached loader data without a server round-trip
- **IGDB response caching:** game metadata persisted in the PostgreSQL `Game` table acts as a durable cache
- **Release-date refresh — lazy, on open, no cron (spec 029):** opening Home or the Library fires a client-side POST (`refreshReleaseDatesFn`, worker-split) *after* mount, so pages never wait for IGDB. Each visit checks at most 100 of the person's library games that are due (daily within 14 days of an exact date, weekly otherwise, released games never; a legacy no-precision row once), batch-fetches them from IGDB (chunks of 100, 300 ms pause), and writes with a **compare-and-set** update keyed on the stored `releaseDate` + `releaseDatePrecision` so two overlapping visits record a move once. The result is not pushed into the open page: corrections show on the next open. Failures stamp nothing, so the game is retried on the next visit. The shared `Game` row is corrected for every user who has the game. There is no scheduler for this job; a cron would only be justified for notifications sent while the app is closed. (ADR-010 adds the one exception: a yearly sweep that freezes year-in-review recaps.)
- **Distributed cache (optional):** Upstash Redis (`UPSTASH_REDIS_REST_*`) for hot-path read-through / rate-limit primitives

---

## 4. External Services & APIs

**Game Metadata:** IGDB

- Token cache + REST client in `src/shared/api/igdb/`; OAuth token refreshed lazily with a 60s safety margin
- Search/detail exposed as entity queries (`entities/game/api/*.server.ts`, e.g. `searchGames`, `getGameDetails`, `getRelatedGames`, `getTimesToBeat`) wrapped by feature `createServerFn`s
- First-lookup games are upserted into the local `Game` table (durable cache)
- **Release-date mapping (spec 029):** `mapIgdbReleaseDate` in `src/shared/api/igdb/release-date.ts` turns IGDB's `first_release_date` plus its dated `release_dates` entries (`date_format`: 0 day, 1 month, 2 year, 3–6 quarters Q1–Q4, 7 TBD) into `{ releaseDate, precision }`. It picks the most precise entry that carries the first-release timestamp, rebuilds the period start from `y`/`m` (IGDB's placeholder `date` differs by format), and treats "no first release date and every entry TBD/undated" as TBA. Unknown formats return `"unknown"` and only stamp the check. The batch refresh lives in `getGamesReleaseInfoByIgdbIds` (any transport failure → `UpstreamError`). Formats were pinned from live responses (`src/shared/api/igdb/__fixtures__/`, owner-run `inspect:igdb-release-dates`).

**Steam:** account connect/disconnect + profile read are active (OpenID assertion verified against Steam before trust). Library import / sync surfaces exist; the original Lambda enrichment pipeline was retired (spec 015) and is **reinstated as a background sync (spec 030)**. PSN/Xbox are no longer blocked on a missing pipeline: they reuse the same `ImportJob` + queue transport and are separate specs.

- **Background Steam sync (spec 030):** the user clicks "Sync" (never scheduled). `startSteamSyncFn` inserts an `ImportJob` row (partial unique index: one active job per user + storefront) and sends one message to SQS `gather-q`. **λ gather** fetches the Steam library, upserts `ImportedGame` rows, resolves what the shared `Game` catalogue already knows via `Game.steamAppId`, and chunks the rest (≤200) onto `enrich-q`. **λ enrich** (max concurrency 2) makes one batched IGDB `/external_games` request per chunk, upserts `Game`, links `ImportedGame.gameId`, optionally adds games to the library, and records progress once per chunk (`doneChunkIndexes`, since SQS is at-least-once). The web app polls `getSteamSyncStatusFn` only while a job is active or its notice is unseen. Handlers in `src/lambdas/` are thin adapters over `features/storefront-sync/api/*.worker.ts`, so the coverage gate covers the policy. A `SyncQueue` port has `sqs` and `inline` transports (`STOREFRONT_SYNC_QUEUE`; `inline` runs in-process for dev/tests and is rejected when `NODE_ENV=production`).
- **Steam play history and achievements (spec 033):** the gather stage now writes through `recordSteamSync` (`entities/imported-game`), one transaction under a per-user advisory lock that reads the baseline playtime, computes `SteamPlaytimeDelta` and `SteamLastPlayed` rows with the pure `computeSteamHistory`, upserts `ImportedGame` and sets `ImportJob.playHistoryRecordedAt`. A redelivered message either rolls back or finds the baseline already moved, so nothing is counted twice and there is deliberately no per-job unique key. The legacy `importSteamLibraryFn` writer is gone. After the transaction commits, gather enqueues achievement chunks (≤40 appids; games with a delta this sync, minus fresh `SteamAchievementProbe` misses, capped at 300 per sync) onto a separate best-effort queue, `achievements-q`. **λ achievements** (max concurrency 2, the SQS minimum, with a 400 ms pacer per instance so both together stay at about 5 calls a second, well inside Steam's 100,000 calls a day) calls `ISteamUserStats/GetPlayerAchievements` per game through `shared/api/steam/achievements-fetch.ts`: no stats writes a probe row, a private profile sets `ImportJob.achievementsReadable = false` and stops the sync's remaining chunks, and 429/5xx retry through the queue. Achievements never count toward `ImportJob` completion, so the job finishes as before whatever happens here. The `steamId64` stays out of messages and logs.
- **Year-end close (spec 033):** a third AWS-side path next to the sync. An EventBridge Scheduler schedule posts a static `{ v: 1, kind: "sweep" }` message to `year-review-close-q` on Jan 1 to 3; **λ year-review-close** pages every eligible user (created before the year ended, no `CLOSED` row yet, keyset pages of 200 by `id`), enqueues one `close { userId, year }` per user and the next `sweep` page, and each `close` runs `closeYearReview(userId, year, "SCHEDULED")`, which is idempotent (an already closed recap is a no-op). The year is derived in the Lambda as the current UTC year minus 1, because a Scheduler payload is static. The same `closeYearReview` also runs on the web tier as the close-on-read fallback (ADR-010), with `source: "READ"`. The close graph imports only Prisma and `env.core.ts`, never `@tanstack/*`, `getRequest` or auth.
- **IGDB matching moves to sync time (spec 030):** games are matched in bulk during the sync, superseding spec 003's on-demand matching at single-game add; the manual IGDB search stays as the fallback for unmatched rows. `ImportedGame` is the staging store (new `gameId` FK + `lookedUpAt`, independent of `igdbMatchStatus`, which remains user curation) — no S3 staging.
- **IGDB rate limit:** IGDB allows ~4 req/s globally (8 open requests), so the queue consumer is the rate limiter (`enrich-q` max concurrency 2, ≤1 IGDB request per message, shared pacer in `shared/api/igdb`); 429/5xx/timeouts retry through the queue (`ReportBatchItemFailures`), no in-Lambda sleeping.

**File Storage (avatars):** AWS S3 (LocalStack locally). Presigned PUT via `getAvatarPresignedUrlFn` (MIME allow-list + 10 MB cap, enforced server-side); key scoped `${S3_AVATAR_PATH_PREFIX}${userId}/${uuid}.<ext>`.

**Integration patterns:** external calls are wrapped at the `shared/api/<service>/` boundary and surface failures as `UpstreamError`; IGDB/Steam base URLs are hardcoded (no user-controlled URL construction → no SSRF).

---

## 5. Infrastructure & Deployment

**Hosting:** **Vercel** (single project; Root Directory = `savepoint-tanstack/`)

- TanStack Start builds through **Nitro**; Nitro auto-selects its **Vercel preset** from the `VERCEL` env var at build time (locally it uses the `node-server` preset → `.output/server/index.mjs`). No `vercel.json` — the project's dashboard settings handle the pnpm-workspace monorepo (install at workspace root, build `pnpm --filter savepoint-tanstack build`).
- **Cutover** = swapping the Vercel project Root Directory to `savepoint-tanstack/`. Rollback = revert it; no data migration to undo (shared DB). Runbook: `savepoint-tanstack/docs/{vercel-deployment,cutover-rollback}.md`.

**Database:** Neon (managed Postgres).

**File Storage / Auth:** AWS S3 (avatars) + AWS Cognito (identity). Both provisioned via Terraform in `infra/` (currently Cognito + S3 modules).

**Background sync pipeline (spec 030):** a second, AWS-side compute path next to Vercel, provisioned by the isolated stack `infra/stacks/storefront-sync/` (`modules/pipeline/`, account-level `shared/`, per-env roots).

- **Resources per env:** four SQS queues (`gather-q`, `enrich-q`, and from spec 033 `achievements-q` and `year-review-close-q`), each with a DLQ (retention 4 days, DLQ 14 days, SSE-SQS, `maxReceiveCount 3`); four Lambdas (`nodejs22.x`, arm64, 512 MB; gather 120 s, enrich 60 s, achievements 60 s, year-review-close 120 s) created from a committed stub with `ignore_source_code_hash` because code ships from CI; event source mappings with batch size 1, `ReportBatchItemFailures` and `scaling_config.maximum_concurrency` (gather 5, enrich 2, achievements 2 (the SQS minimum; its pacer is halved to match), year-review-close 2 to protect Neon connections), no reserved concurrency; four SSM SecureString parameters created with a placeholder and `ignore_changes` (real values set by the owner with `aws ssm put-parameter`). No VPC/NAT/Secrets Manager: the Lambdas reach Neon through its pooled URL (pool size 1).
- **Year-review sweep schedule (spec 033):** the stack's first EventBridge Scheduler resource, `savepoint-prod-year-review-sweep` in the `default` group, `cron(0 14 1-3 1 ? *)` in UTC with no flexible window and 5 retries within 1 hour. Jan 1 14:00 UTC is already past midnight in every time zone (UTC-12 included); the Jan 2 and Jan 3 runs are cheap, idempotent catch-ups. It targets `year-review-close-q` through its own execution role (`savepoint-prod-year-review-sweep-scheduler`, trust limited by `aws:SourceAccount` and `aws:SourceArn`, `sqs:SendMessage` on that queue and the schedule's DLQ only) and has its own DLQ for undeliverable invocations. The schedule has no `tags` argument; its role and DLQ carry the required tags. The sweep must be applied before 2027-01-01 14:00 UTC; close-on-read covers any gap.
- **Identity:** no long-lived keys. Vercel assumes an OIDC role limited to `sqs:SendMessage` on `gather-q`; GitHub Actions assumes an OIDC role limited to `lambda:UpdateFunctionCode` on the four functions. Gather's role also gets `sqs:SendMessage` on `achievements-q`, and the year-review-close Lambda on its own queue. Both OIDC providers live in `shared/`.
- **State and isolation:** S3 backend with `use_lockfile = true`; the stack never reads or modifies the stateless `infra/envs/*` roots (live Cognito/S3). Terraform and provider versions are exact-pinned. Applies, `put-parameter` and the first deploy are owner steps: `infra/docs/storefront-sync-runbook.md`.
- **Code delivery:** `deploy.yml` gains a `deploy-lambdas` job — `scripts/build-lambdas.mjs` (esbuild, ESM, deterministic zips in `dist-lambdas/`), then GitHub OIDC → `update-function-code` for all four functions. The Lambda bundle is smoke-checked in CI to contain no `@tanstack`, `better-auth`, React or S3 modules.
- **Env split:** Lambdas validate only `env.core.ts` (`coreEnv`: DB, IGDB, Steam key, log level, queue URL and tuning), never the web-only `env.ts`.

**Infrastructure as Code:** Terraform (`infra/`), `dev` / `prod` envs, local state per env for the Cognito + S3 roots; the storefront-sync stack uses remote S3 state (see above).

**Local Development:**

- Docker Compose: PostgreSQL (`:6432`), pgAdmin (`:5050`), LocalStack S3 (`:4568`)
- Dev server: `pnpm --filter savepoint-tanstack dev` on `localhost:6060`
- Env via `.env` (never committed; `.env.example` provided); all keys validated by `env.ts`

**CI/CD (GitHub Actions):** `pr-checks-tanstack.yml`, path-conditional on `savepoint-tanstack/**`

- Format check, ESLint (incl. **alias-aware** `eslint-plugin-boundaries` FSD enforcement), TypeScript typecheck
- **Production build** (`prisma generate && vite build`) — catches client/server bundler-graph breaks the type/lint/test steps miss
- **Merged unit + integration coverage** gate (v8) on `src/{entities,features}`: statements ≥ 85, branches ≥ 86, lines ≥ 83, functions ≥ 79
- **Migration validation:** `prisma validate`, a schema-drift check, and a warning on destructive migrations (`DROP` / `ALTER COLUMN TYPE`)
- **Supply chain:** `pnpm audit --prod --audit-level=high` and a 7-day dependency-freshness quarantine (`scripts/check-package-freshness.mjs`)
- **Deploy (`deploy.yml`, push to `main`):** applies Prisma migrations to production (GitHub environment `production`); the application deploy itself is Vercel's Git integration

---

## 6. Observability & Monitoring

- **Application logging:** Pino (structured JSON), surfaced through Vercel's runtime/function logs. Log levels `error`/`warn`/`info`/`debug` configurable via `LOG_LEVEL`.
- **Platform:** Vercel deployment + function logs and built-in analytics for request/latency/error signals.
- **Database:** Neon's built-in metrics + slow-query insight.
- **Background sync Lambdas (spec 030):** structured pino logs (`{jobId, userId, messageId, receiveCount}`; `steamId64` is never logged) go to explicit CloudWatch log groups, `/aws/lambda/savepoint-<env>-storefront-<stage>`, 7-day retention, managed in Terraform. Spec 033 adds two groups to the same pattern, `/aws/lambda/savepoint-<env>-storefront-achievements` and `/aws/lambda/savepoint-<env>-storefront-year-review-close` (7-day retention, Terraform-managed); the close Lambda's lines carry `{userId, receiveCount}`. Failures are inspected there plus in the four queue DLQs and the sweep schedule's own DLQ, `savepoint-<env>-storefront-year-review-sweep-schedule-dlq` (read the message, fix, redrive from the SQS console). An achievements DLQ message never affects an import job; a close or sweep DLQ message is a recap that close-on-read still serves. `ImportJob.updatedAt` doubles as a heartbeat: a job with no progress for 30 minutes is expired lazily to `FAILED(STALLED)` on the next read, so a user is never stuck on a dead job. DLQ alarms are deferred.
- **Solo-developer context:** observability stays platform-native (Vercel + Neon) to minimize operational overhead — no self-managed APM stack; the only CloudWatch surface is the four Lambda log groups above, read on demand with no dashboards or alarms.

---

## 7. Testing Strategy

**Philosophy:** TDD per slice (tests precede implementation for query + server functions). Integration tests use a real PostgreSQL DB.

**Vitest — two projects:**

- **`unit`** (`*.unit.test.ts`, `*.test.tsx`): jsdom for components, node for logic; Prisma mocked. Fast.
- **`integration`** (`*.integration.test.ts`): node + real PostgreSQL (per-test isolated DB), run sequentially. Worker-split features import the **worker**, not the `createServerFn` wrapper (foot-gun #8).

**Coverage:** merged unit+integration v8 report over `src/{entities,features}` (barrels/types excluded). Enforced thresholds (`vitest.config.ts`): statements 85 (the original cutover gate), branches 86, lines 83, functions 79. `pnpm --filter savepoint-tanstack test:coverage` runs both projects + enforces. Current suite: ~2740 unit + ~1010 integration tests.

**Conventions:** element/action vocabulary maps, given/when/then `describe` nesting, arrange-in-`beforeEach`, strings-over-regex queries; tests verify user-observable behavior, not call-envelope shape. Regression guards live in `test/eslint/` (FSD boundary + alias resolution) and `test/canary/` (harness wiring) — do not delete.

**E2E:** deferred (added after cutover stabilizes). Playwright is a devDependency used only by `scripts/design-review/` to capture phone/desktop screenshots and run layout checks (not an e2e suite).

---

## 8. Security Considerations

- **Auth:** Better Auth session tokens in httpOnly cookies; CSRF handling built in; Cognito OAuth upstream; credentials provider gated to non-prod.
- **Authorization:** every mutation requires a validated session; `userId` resolved server-side via `requireUserId()` (never from client input); **privacy invariants enforced at the entity layer** (throw `NotFoundError` for missing-or-denied) so RPC calls can't bypass route gates.
- **Input validation:** Zod **validate-twice** (`validator` + handler re-parse, since programmatic callers bypass the network validator); Prisma parameterized queries; ID inputs use `z.string().min(1)` (Better Auth emits 32-char nanoids, never `.cuid()`).
- **Bundler boundary:** `import-protection` keeps `.server.*` modules (db, auth, secrets, entity queries) out of the client bundle; public barrels expose only client-safe surface.
- **Secrets:** all via `env.ts`-validated env vars; `.env` never committed; S3 presign enforces MIME + size; Steam OpenID assertion verified before trust.
- **Dependencies:** exact-pinned versions; lockfile committed; Dependabot; CI runs `pnpm audit --prod` and a 7-day publish-age quarantine on new versions.

---

## 9. Feature-Sliced Design (FSD) Architecture

`savepoint-tanstack/src/` is organized in canonical FSD layers (top imports down only):

```
app  →  routes  →  widgets  →  features  →  entities  →  shared
```

| Layer | Holds |
|---|---|
| `app/` | providers, root wiring, global styles, root error boundary |
| `routes/` | TanStack file-based routes — thin loaders + route components |
| `widgets/` | composite UI blocks (header, profile overview, library page, game detail) |
| `features/` | user-intent slices — `model/` (schemas+types), `api/` (server fns + workers), `ui/` |
| `entities/` | domain nouns — `model/`, `api/` (`.server.ts` queries throwing `AppError`), `ui/` (display-only) |
| `shared/` | `lib/` (db, logger, errors, auth), `ui/` (shadcn primitives), `config/` (env), `api/` (S3, IGDB, Steam clients) |

**Import rules (enforced by `eslint-plugin-boundaries`, alias-aware):**

- Direction is strictly downward (`app > routes > widgets > features > entities > shared`).
- **No cross-slice imports inside `features/` or `entities/`** — enforced via per-slice capture groups (same-slice barrel/intra-slice imports allowed; cross-slice forbidden). Cross-feature reuse goes through `shared/` or an entity.
- **`widgets/` may compose other widgets** (documented carve-outs in `DIVERGENCES.md`).
- Server fns live in `features/*/api/`; entity queries in `entities/*/api/`. Feature fns compose entity queries; entity queries never import features.

> The boundary linter resolves the `@/` path alias (via `eslint-import-resolver-typescript`) so it actually enforces these rules on real imports — a gap fixed during the Slice 23 FSD audit, regression-guarded by `test/eslint/`.

Per-layer agent rules: `.claude/rules/tanstack/`. App conventions: `savepoint-tanstack/CLAUDE.md`; DAL vocabulary: `CONTEXT.md`; runtime traps: `FOOT-GUNS.md`; divergence log: `DIVERGENCES.md`.

---

## Architecture Decision Records

**ADR-001: Why TanStack Start (migrated from Next.js 16)?**
Spec 021 replaced the Next.js App Router foundation with TanStack Start v1 to get a simpler full-stack model (loaders + `createServerFn`, no RSC serialization), faster client-side navigation (loader caching vs per-navigation RSC round-trips — measurably faster page loads post-cutover), less framework lock-in (Vite/Nitro deploys anywhere, not just Vercel-optimized), and a leaner DAL. The migration was user-invisible (same data, sessions, URLs).

**ADR-002: Why the "C2" two-layer DAL (throw `AppError`) over the prior four-layer + `Result` types?**
The legacy app used handler → use-case → service → repository with `HandlerResult`/`ServiceResult`/`RepositoryResult` wrappers. The rewrite collapses this to **entity queries (throw) + feature `createServerFn` wrappers**, with routes catching via `errorComponent`. Fewer layers between request and data, no Result-unwrapping boilerplate, and a bounded 5-class `AppError` taxonomy. Privacy/ownership invariants live on the entity so they can't be bypassed.

**ADR-003: Why PostgreSQL + Prisma?** (unchanged) Relational model (users → library items → games → journal entries), complex filtered/joined queries, ACID for library/journal writes, mature tooling.

**ADR-004: Why Vercel + Nitro (over the previously-documented ECS Fargate/RDS plan)?**
The app deploys as Vercel serverless functions via Nitro's Vercel preset against Neon Postgres — no container/cluster/ALB/VPC to operate. This matches the solo-developer operational budget; the earlier ECS Fargate + RDS + ALB design was never deployed. Cutover and rollback are a one-line Vercel Root-Directory change with no data migration.

**ADR-005: Why FSD with alias-aware boundary enforcement?**
Canonical FSD layers with per-slice capture-group rules in `eslint-plugin-boundaries`. The Slice 23 audit found the linter wasn't resolving the `@/` alias (enforcing nothing); fixing the resolver + adding a regression guard made the boundary rules real, so violations now fail at PR time.

**ADR-006: Why LocalStack for local S3?** (unchanged) Integration-tests file-upload flows without AWS cost; production-parity S3 API; CI-friendly.

**ADR-007: Why `.server.ts` as a bundler boundary?**
TanStack Start's `import-protection` forbids `*.server.*` in the client bundle. This enforces server-only code (db, auth, entity queries) staying server-side by construction; `createServerFn` files are intentionally *not* `.server.ts` (they are the client-callable RPC bridge). Public barrels must expose only client-safe surface — re-exporting a server-only value into a client-reachable barrel breaks the production build (a class of failure the CI build gate now catches).

**ADR-008: Why refresh release dates on open instead of a cron job?** (spec 029)
Release dates move, and the app only ever shows them to someone who has opened it, so correcting a game's date when its owner opens Home or the Library gives the same visible freshness as a scheduler with no extra infrastructure (no Vercel cron, no queue, no secrets, no cold-start budget). Work is bounded (≤100 games per visit, throttled by `releaseDateCheckedAt`), never blocks rendering, and a compare-and-set write keeps concurrent visits from double-recording a move. The trade-off is that a change shows on the *next* open and that an unopened account is not refreshed — acceptable because there are no alerts outside the app. Revisit only if notifications while the app is closed are ever added.

**ADR-009: Why SQS + Lambda for the background storefront sync (over Vercel Queues or in-request work)?** (spec 030)
A library sync is hundreds of IGDB lookups that must stay under IGDB's ~4 req/s global limit, which a serverless request cannot do within its time budget, so the work moves to a queue. The queue consumer *is* the rate limiter: `enrich-q` runs at max concurrency 2 with one batched IGDB request per message, and retries ride SQS visibility timeouts and DLQs instead of in-function sleeping. Vercel Queues is included on Hobby, but Hobby is non-commercial with a 300 s function ceiling, and the owner preferred AWS and accepted a second cloud; the Vercel runtime stays the web tier. At hobby scale the Lambda always-free tier (1M requests + 400k GB-s/month) covers the workload at about $0 (roughly $28/month only at ~10k daily syncs), and SQS is free at this volume. Two Lambdas (gather, enrich) keep one path for every storefront, so Xbox/PSN reuse it. S3 staging was dropped: `ImportedGame` already is the staging store. The stack is isolated (`infra/stacks/storefront-sync/`, own remote state) so it never risks the hand-edited Cognito/S3 roots. Trade-offs: a second cloud to operate (CloudWatch logs, deploy-time `update-function-code`, OIDC roles) and a separate Lambda bundle with its own env schema; accepted because it is owner-triggered, low-volume and cheap. Revisit if Vercel Queues/Functions fit a commercial plan or the sync moves to scheduled fan-out.

**ADR-010: Why a yearly EventBridge Scheduler sweep plus close-on-read to freeze the year in review (amending ADR-008's "no scheduler")?** (spec 033)
A year-in-review recap must not change after the year ends, but its source rows are mutable (status, endings, notes) and cascade-delete with a library removal, so a past recap derived live would silently rewrite history. The recap is therefore **closed once** into a frozen `jsonb` snapshot (`YearReview.content`), by whichever comes first: a scheduled sweep (EventBridge Scheduler → `year-review-close-q` → Lambda, Jan 1 to 3 at 14:00 UTC) or the first read of the past year (close-on-read, the same idempotent `closeYearReview`, first writer wins by compare-and-set like ADR-008's date update). This **amends ADR-008 for this one yearly job**: ADR-008 rejected a scheduler because release dates only matter to someone who has opened the app, but a freeze has to happen at a fixed moment for everyone, including people who never open the recap. Close-on-read alone leaves a person who edits in January and opens the recap in March with a recap that already reflects those edits, and a person who never opens it with none, which breaks the freeze guarantee. The sweep includes users who never opened anything for that reason. **Close-on-write** (keeping a recap row current on every status, note or library change, or replaying an event log) was rejected: the facts come from many writers (statuses, journal notes, playthroughs, Steam syncs, cascade deletes), so every one of them would have to maintain the snapshot and any missed path would silently corrupt it, whereas one idempotent close reads the year once, in one consistent RepeatableRead transaction, and every other write path stays unaware. **Trade-offs accepted:** state facts (statuses, endings, Playing, Up Next, note edits and deletes, library removals, evening length) are captured at close time, not at local midnight, so a change made in the gap between a person's local midnight and the sweep lands in the closed recap (at most about 28 h at UTC+14, about 2 h at UTC-12, less if they open the recap earlier); dated facts stay exact because they are bounded by the year end and by `createdAt < Ye`. EventBridge Scheduler is new to the stack and the close Lambda runs under the same spec 030 conventions (stub zip, OIDC deploy, `env.core.ts`, 7-day log group, `ReportBatchItemFailures`, DLQ). Catch-ups: the Jan 2 and Jan 3 runs, the idempotent close and close-on-read. Revisit with hourly sweeps across Dec 31 to Jan 1 filtered by `user.timeZone` if the drift window matters.

---

**Document Metadata:**

- **Version:** 3.4
- **Last Updated:** 2026-12-17 (suggestions from the owned backlog — spec 032)
- **Status:** Active
- **Maintained By:** Solo developer with AI assistance
- **Review Cadence:** After each major phase completion
- **Changes in v3.4:**
  - §3: catalogue categories (`Genre` / `Theme`, their links, the `Game.categoriesFetchedAt` marker and the four paths that write it) and suggestion state (`SuggestionPick`, `SuggestionDay`, `SuggestionSnooze`, device-day resolution under a per-user advisory lock, why the snooze is not on `LibraryItem`).
- **Changes in v3.3:**
  - §3: year-in-review data (`YearReview` open/close lifecycle, frozen `jsonb` content and its `select`-around privacy rule, four hand-written CHECKs), the four Steam history tables and the two new `ImportJob` columns, the `tz` cookie with `user.timeZone`, and `user.generatedHandle` for the recap address; ADR-008's "no scheduler" line points at ADR-010.
  - §4: Steam history in gather (`recordSteamSync`), the best-effort achievements queue and Lambda, and the year-end close Lambda.
  - §5: the stack grows to four queues and four Lambdas plus the EventBridge Scheduler sweep schedule (`cron(0 14 1-3 1 ? *)`, own DLQ and execution role).
  - §6: two new log groups and the schedule DLQ.
  - ADR-010: Scheduler sweep plus close-on-read; amends ADR-008 and records why close-on-write was rejected.
- **Changes in v3.2:**
  - §4: replaced the stale "paused on dependency" Steam line; background Steam sync pipeline (SQS gather/enrich + Lambdas, `ImportJob`, bulk IGDB matching at sync time) and the IGDB rate-limit design. Spec 030 text, being implemented.
  - §5: background sync pipeline infra (`infra/stacks/storefront-sync/`: SQS + DLQs, Lambdas from a stub, SSM, Vercel/GitHub OIDC roles, remote S3 state), `deploy-lambdas` job, `env.core.ts` split.
  - §6: CloudWatch log groups (7-day retention) for the Lambdas, DLQ inspection, job heartbeat/stall expiry.
  - ADR-009: SQS + Lambda over Vercel Queues.
  - Spec 003 gains a Change Log note: background matching supersedes on-demand matching at single-game add.
- **Changes in v3.1:**
  - §3: `Game` release precision (`ReleaseDatePrecision`), `releaseDateCheckedAt`, moved-from marker and its three `CHECK` constraints; lazy refresh-on-open (client-fired POST, compare-and-set, no cron) under caching.
  - §4: IGDB release-date mapping and the batch release-info fetch.
  - ADR-008: refresh on open instead of a cron job.
  - Drift adopted from the code at the same time: migrations owned by `savepoint-tanstack/` and applied by `deploy.yml`, CI migration validation + supply-chain jobs, `.validator` and `context.user` guards, current test size and the four coverage thresholds, Base UI / `base-maia`, and Playwright used only for design-review screenshots.
- **Changes in v3.0:**
  - Rewrote the document to describe the deployed **TanStack Start** (`savepoint-tanstack/`) architecture; removed the Next.js/`savepoint-app/` four-layer DAL, `createServerAction`, `Result`-type, and RSC detail (legacy app retained briefly as rollback insurance, then deleted).
  - §1: TanStack Start v1 + Vite/Nitro + the C2 two-layer DAL (throw `AppError`); `.server.ts` bundler boundary.
  - §2: Better Auth mounted via the `routes/api/auth/$.ts` catch-all (Web Request/Response, no `toNextJsHandler`/`nextCookies`); `requireUserId`/`requireUserIdOrRedirectFn` gates; cross-app session continuity.
  - §3/§5: corrected production infra to **Vercel + Neon + S3 + Cognito** (the documented ECS Fargate/RDS/ALB/VPC stack was never deployed); Prisma client generated during build.
  - §7: Vitest two-project setup + merged coverage gate (statements ≥85).
  - §9: rewrote FSD to the `app/routes/widgets/features/entities/shared` layer map with alias-aware boundary enforcement.
  - ADRs: replaced the Next.js/four-layer/ECS ADRs with TanStack Start, C2 DAL, Vercel/Nitro, FSD-enforcement, and `.server.ts`-boundary decisions.

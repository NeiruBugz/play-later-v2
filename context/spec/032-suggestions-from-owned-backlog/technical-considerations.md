# Technical Specification: Suggestions from the Owned Backlog

- **Functional Specification:** [functional-spec.md](./functional-spec.md)
- **Status:** Completed
- **Author(s):** Nail Badiullin (with Claude; specialist input from prisma-database, tanstack-fullstack, react-frontend)

Paths are relative to `savepoint-tanstack/` unless they start with `context/`. The raw inventory is in [research-notes.md](./research-notes.md). Choices marked **Confirmed** were settled with the owner on 2026-12-04; choices marked **Assumption** were not, and are listed again in §5.

---

## 1. High-Level Technical Approach

Four parts, all inside the existing app. No new service, no new env var, no new `AppError` subclass.

1. **Catalogue categories stored on games.**
   - IGDB **genres and themes** (**Confirmed**: themes included, because IGDB has no "Roguelike" genre and its genres alone are broad) are written into `Genre`/`GameGenre` (tables exist, never written today) and new `Theme`/`GameTheme` tables.
   - A `Game.categoriesFetchedAt` marker records that the write happened.
   - Writes ride the spec-028 enrichment path (game page, add game, single Steam import, backfill script) and the Steam bulk sync's existing IGDB request.
2. **Suggestion state:** three small tables.
   - `SuggestionPick`: when each game was last shown for each kind.
   - `SuggestionDay`: "today was decided, and was the section shown".
   - `SuggestionSnooze`: "Not now".
3. **Suggestion resolution:** one entity query that runs in a transaction under a per-user advisory lock.
   - It takes the **device day** from the client and returns 0–3 suggestions.
   - Ranking and turn order are done in SQL, one `LIMIT 1` query per kind.
   - The rules for today's pick, replacement, Undo and "hidden all day" all follow from one ordering, so none of them needs special-case code (§2.5).
4. **UI:** a "Something else?" section inside the existing Home widget (`widgets/dashboard-page`).
   - It is fetched with TanStack Query **after Home loads** (**Confirmed**), because the server doesn't know the device day during server-side rendering.
   - It refetches whenever the router reloads, so the existing Start playing and Up Next hooks stay unchanged.

---

## 2. Proposed Solution & Implementation Plan (The "How")

### 2.1 Sequencing and slices

Every slice ships green (`format:check`, `lint`, `typecheck`, `test:unit`, `test:integration` because every slice touches server/DB paths, `build`).

| # | Slice | Kind |
|---|---|---|
| 0a | Migration 1 (§2.2). IGDB category fetch + writer (§2.3). Enrichment step, game-page write, Steam bulk piggyback | data |
| 0b | Extend the backfill script; run it against Neon after 0a deploys; it reports coverage | ops |
| 1 | Migration 2 (§2.2). `entities/suggestion` queries + resolve + snooze (§2.4–2.5), with integration and parity tests | data + logic |
| 2 | `features/home-suggestions`: server fns + workers, device-day parsing, query + hide hooks (§2.6) | server + model |
| 3 | Home section + card in `widgets/dashboard-page` (§2.7) | UI |
| 4 | Owner review on phone (390 × 844) then desktop (1440 × 900), Light and Dark, via `scripts/design-review`; architecture doc update (§2.8) | review + docs |

Slice 1 can start once Migration 1 is merged. Slice 3 depends on 2. The taste kind only becomes useful once 0b has run.

### 2.2 Data model

**Migration 1: `add_game_categories`** (additive):

| Model | Column / key | Type | Purpose |
|---|---|---|---|
| `Game` | `categoriesFetchedAt` | `DateTime?` | Null means genres and themes were never fetched. Set even when IGDB returns none, so "checked, none" is never refetched. Null-only: no periodic refresh |
| `Theme` (new) | `id` cuid PK, `igdbId Int @unique`, `name @unique`, `slug @unique`, `createdAt`, `updatedAt` | — | Mirrors `Genre` (`prisma/schema.prisma:377-386`). IGDB numbers genres and themes separately, so the two can't share a table |
| `GameTheme` (new) | `gameId`, `themeId`, `@@id([gameId, themeId])`, `@@index([themeId])`, both FKs `onDelete: Cascade` | — | Mirrors `GameGenre` (`:404-412`) |

**Migration 2: `add_home_suggestions`** (additive):

| Model | Column / key | Type | Purpose |
|---|---|---|---|
| enum `SuggestionKind` | `TASTE`, `FOLLOWED`, `SHORT` | — | — |
| `SuggestionPick` (new) | `libraryItemId Int` (FK → `LibraryItem`, cascade), `kind SuggestionKind`, `lastShownDay @db.Date`, `shownAt timestamptz default now()`; `@@id([libraryItemId, kind])` | — | One row per item and kind, upserted when the item is shown for that kind on a new day. Today's picks are the rows with `lastShownDay = today`, ordered by `shownAt`. Bounded at 3 × library size; needs no pruning |
| `SuggestionDay` (new) | `userId String @id` (FK → `user`, cascade), `day @db.Date`, `sectionShown Boolean`, `shownKinds SuggestionKind[]` | — | The "decided today" marker. Without it, "hidden at the first visit, so hidden all day" (spec §2.5) can't be told apart from "not decided yet". `shownKinds` (own migration, added during implementation) records which kinds were shown: removing a suggested game from the library cascades its pick row away, and without this a kind whose only game was removed looks like a kind that had none |
| `SuggestionSnooze` (new) | `libraryItemId Int @id` (FK → `LibraryItem`, cascade), `hiddenUntil @db.Date` | — | "Not now". Eligible again when `today >= hiddenUntil`. Hide upserts `today + 14`; Undo deletes the row |

Why the snooze is not a `LibraryItem` column: `LibraryItem.updatedAt` is `@updatedAt`, and it drives the library's "recently updated" sort (`src/entities/library-item/api/get-library.server.ts:43`) and the Home Playing order (`src/features/dashboard/api/get-dashboard-page-data.worker.ts:45`). Writing a snooze there would reorder the library, which breaks spec §2.6 ("changes nothing else about it"). `SuggestionPick` has no `userId` column: every query starts from `LibraryItem WHERE "userId" = …`, which keeps the ownership check in the entity query.

No new indexes. Candidate scans use `LibraryItem(userId, status)`, `@@unique(userId, gameId)` and `(userId, rating)`. The link tables use their primary keys plus the `genreId`/`themeId` indexes. Backlogs are hundreds of rows per user.

**Pre-deploy check** on Neon: run `SELECT count(*) FROM "Genre"` and `SELECT count(*) FROM "GameGenre"`. Legacy rows from the Next.js era may exist. They are harmless: `createMany skipDuplicates` won't collide fatally, and every taste query requires `Game.categoriesFetchedAt IS NOT NULL`, so legacy links on unfetched games are ignored until the game's links are replaced.

### 2.3 Catalogue categories (genres + themes)

**IGDB fetch.** `src/entities/game/api/get-game-categories.server.ts`:
- `getGameCategories(igdbIds)` calls `/games` with `fields id,genres.id,genres.name,genres.slug,themes.id,themes.name,themes.slug; where id = (…); limit 10;`.
- It returns `Map<igdbId, { genres, themes }>`. A game missing from the response maps to empty lists.
- Zod schemas live next to the existing IGDB schemas (`src/shared/api/igdb/schemas.ts`). On transport or schema failure it throws `UpstreamError`.

**Writer.** `src/entities/game/api/write-game-categories.server.ts`:
- `writeGameCategories(rows: { gameId, genres, themes }[])` runs one transaction per batch:
  1. `genre.createMany` / `theme.createMany` with `skipDuplicates`.
  2. `findMany` by `igdbId` to get the ids.
  3. Replace the links for those games: `deleteMany` then `createMany`.
  4. `game.updateMany({ categoriesFetchedAt: now })`.
- If a legacy name or slug collides under a different `igdbId`, that row is skipped. The link is then missing from the `findMany`, and the writer logs a warning and carries on.

**Writers, i.e. who calls it:**

| Where | How |
|---|---|
| `ensureGameEnrichment` / `ensureGamesEnrichment` (`src/entities/game/api/ensure-game-enrichment.server.ts`) | A third step beside times and tint: `needsCategories = categoriesFetchedAt === null`, batched 10 per request. It is covered by the existing soft-fail (log, leave the marker null, retry on a later view). `EnrichableGame` and the backfill `select` gain `categoriesFetchedAt`. This covers add game, single Steam import and the backfill |
| Game page (`getGameDetails`, `src/entities/game/api/get-game-details.server.ts`) | The details payload already carries genres and themes (`get-game-details-by-slug.ts:24-33`). Add `genres.slug` and `themes.slug` to `DETAILS_FIELDS`, and write from the payload when the marker is null, so no extra IGDB call is made |
| Steam bulk sync (`src/features/storefront-sync/api/enrich.worker.ts` → `upsertGamesFromIgdbBatch`) | **Piggyback, no extra request:** add `game.genres.id/name/slug` and `game.themes.id/name/slug` to `EXTERNAL_GAME_FIELDS` (`src/shared/api/igdb/match-steam-games.ts:16-29`). Add optional `genres`/`themes` arrays to `SearchResponseItemSchema`. `match-steam-games.ts` normalises missing arrays to `[]`; IGDB omits empty arrays, so other callers leave them `undefined`, meaning "not requested". `bringGamesIn` (named `upsertGamesFromIgdbBatch` when this was written) then calls `writeGameCategories` for payloads where the arrays are defined and the stored row's marker is null. This is required by spec §2.7 AC1 |
| Backfill (`scripts/backfill-game-enrichment.ts` → `backfill-game-enrichment.server.ts`) | Add `categoriesFetchedAt: null` to the selection's OR and a coverage line ("games with categories"). Same pacing: 10 per request, 300 ms pause |

**Deploy order:** the migration deploys before the Lambda bundle, because the Prisma client changes and the enrich Lambda writes the new columns.

### 2.4 `entities/suggestion` (new slice)

The structure follows `entities/activity-feed`, which also uses raw SQL over `Follow`, `user` and `LibraryItem`.

| Path | Responsibility |
|---|---|
| `model/suggestion.type.ts` | `SuggestionKind`, `HomeSuggestion`, reason union |
| `model/suggestion.constants.ts` | `KIND_ORDER = [TASTE, FOLLOWED, SHORT]`, `TASTE_MIN_RATED = 3`, `TASTE_MIN_AVG_RATING = 8` (1–10 scale, so 4★), `FOLLOWED_WINDOW_DAYS = 90`, `SHORT_MAX_EVENINGS = 3`, `SNOOZE_DAYS = 14` |
| `api/eligibility.sql.server.ts` | One shared `Prisma.sql` fragment: backlog eligibility + released rule + not snoozed (below) |
| `api/find-taste-candidate.server.ts` | One taste candidate, with the reason category name |
| `api/find-followed-candidate.server.ts` | One followed candidate, with the person's name and status |
| `api/find-short-candidate.server.ts` | One short candidate |
| `api/resolve-home-suggestions.server.ts` | Transaction + lock + day marker + per-kind loop (§2.5) |
| `api/snooze-suggestion.server.ts` | `snoozeSuggestion(userId, libraryItemId, day)` and `unsnoozeSuggestion(userId, libraryItemId)` |
| `index.ts` / `CLAUDE.md` | Barrel (client-safe types only) and slice rules |

**Shared eligibility fragment** (`today` is the device day as `::date`):
- The item: `li."userId" = $u`, `li.status = 'WANT'`, `li."isOwned"`, `li."upNextPosition" IS NULL`.
- Not snoozed: no `SuggestionSnooze` row with `"hiddenUntil" > today`.
- **Released** (spec §2.2):
  - `"releaseDatePrecision"` is not `TBA` and `"releaseDate"` is not null.
  - The period end must be `< today`. With `d = ("releaseDate" AT TIME ZONE 'UTC')::date`, the end is `d` for `DAY` or a legacy null precision; the last day of the month, quarter or year for `MONTH`, `QUARTER` and `YEAR`.
  - **Deliberate divergence:** `isUpcomingRelease` (`src/entities/game/model/release-date.ts:48-77`) treats a row with no date and no precision as released. The spec says no date means not released, so the SQL is stricter. A table-driven parity test pins both the agreement and this one divergence.

**Kind queries.** Each returns the single best candidate for its kind, ordered by turn (below). Each takes an exclusion list `li.id <> ALL($exclude::int[])`.
- **Taste:**
  - Category stats come from `liked`, a CTE: per category (genre or theme, unioned with a source tag), `COUNT(*)` and `AVG(rating)` over every library item of the user with a rating, whatever its status or ownership, restricted to games with `categoriesFetchedAt IS NOT NULL`. It is filtered by `HAVING COUNT(*) >= 3 AND AVG(rating) >= 8`.
  - Each eligible item's reason is its best qualifying category, chosen with `row_number() OVER (PARTITION BY li.id ORDER BY avg DESC, cnt DESC, name ASC)`.
- **Followed:**
  - `JOIN LATERAL` over `Follow → user (isPublicProfile) → LibraryItem` of the followee, for the same game, with status `PLAYING` or `DONE`.
  - The cutoff is `COALESCE("statusChangedAt", "createdAt") >= today - 90`; the coalesce covers legacy null rows.
  - Name: `COALESCE(NULLIF(name, ''), username)`, and the row is skipped if both are null. The newest change wins.
  - **Only `status` and the name are selected.** Rating, `doneReason` and `isOwned` never leave the query, and the response type has no field that could carry them.
- **Short:**
  - Predicate: `g."timeToCreditsSeconds" > 0 AND 2 * g."timeToCreditsSeconds" < 7 * 60 * u."eveningMinutes"`.
  - This is exactly `round-half-up(s / e) ≤ 3` with the `formatEvenings` rounding (`src/shared/lib/evenings.ts`). A grid parity test against `formatEvenings` pins it.

**Turn order** (every kind query):

```
ORDER BY (p."lastShownDay" = today) DESC,
         CASE WHEN p."lastShownDay" = today THEN p."shownAt" END ASC,
         p."lastShownDay" ASC NULLS FIRST,
         li."createdAt" ASC, li.id ASC
LIMIT 1
```

Here `p` is a `LEFT JOIN "SuggestionPick"` on `(li.id, kind)`. The effects:
- Today's earliest still-eligible pick wins. That is the stable pick through the day, and also the original after an Undo.
- Otherwise the game least recently shown wins. Never-shown games come first, oldest-added first (spec §2.5).
- A snoozed item keeps its old `lastShownDay`, so it rejoins in its usual place.
- Rows are written only for picks actually shown, so skipped days, dropped duplicates and hidden sections use no turn.

### 2.5 Resolution algorithm (`resolveHomeSuggestions(userId, deviceDay)`)

Inside `prisma.$transaction`, taking `pg_advisory_xact_lock(hashtext('home-suggestions:' || userId))`. The key is distinct from the Up Next queue lock (`up-next-queue.server.ts`).

1. `today = max(deviceDay, SuggestionDay.day)`. A second device in a western time zone can't reopen yesterday.
2. **First visit of the day** (no marker, or `marker.day < today`):
   - For each kind in `KIND_ORDER`, find a candidate, excluding the ids already chosen.
   - If there is no TASTE and no FOLLOWED pick, upsert `SuggestionDay(today, sectionShown = false)`, write no pick rows, and return `[]`.
   - Otherwise, upsert a `SuggestionPick` for each chosen item (`lastShownDay = today`, `shownAt = now()`), upsert `SuggestionDay(today, true, shownKinds)`, and return the picks.
3. **Later visit, `sectionShown = false`:** return `[]`. Picks are chosen once a day (spec §2.5).
4. **Later visit, `sectionShown = true`:**
   - Only kinds in the marker's `shownKinds` are resolved. There is no late fill-in (spec §2.5: "only remove and replace").
   - For each such kind in order, find a candidate. Exclude games already chosen in this pass, and games that have a today row for a *different* kind, so a replacement never takes another kind's game and later kinds don't reshuffle.
   - A candidate with no today row is a **replacement**: upsert its row, which uses up its turn.
   - If no TASTE or FOLLOWED remains, return `[]`. The marker stays `true`, so an Undo can bring the section back.
5. **Undo needs no special code.** Undoing "Not now" deletes the snooze; undoing "Start playing" restores Want. Either way the original's earlier `shownAt` wins again on the next resolve, and the replacement stops being displayed while keeping its used turn. This matches the spec: "a replacement uses up its turn".

Output, one per displayed kind, in `KIND_ORDER`:

```ts
type HomeSuggestion = {
  libraryItemId: number;
  kind: "TASTE" | "FOLLOWED" | "SHORT";
  game: { slug: string; title: string; coverImage: string | null; timeToCreditsSeconds: number | null };
  reason:
    | { kind: "TASTE"; categoryName: string }
    | { kind: "FOLLOWED"; personName: string; personStatus: "PLAYING" | "DONE" }
    | { kind: "SHORT" };
};
```

The payload carries seconds; the card formats evenings with the user's setting (the spec-028 rule).

### 2.6 `features/home-suggestions` (new slice)

| Path | Responsibility |
|---|---|
| `api/get-home-suggestions-fn.ts` + `.worker.ts` | POST (it writes pick rows). Input `{ today: "YYYY-MM-DD" }`; output `{ suggestions: HomeSuggestion[] }` (0–3) |
| `api/hide-suggestion-fn.ts` + `.worker.ts` | POST. Input `{ libraryItemId: number, today }`; output `{ ok: true }`. Upserts the snooze to `today + 14` |
| `api/unhide-suggestion-fn.ts` + `.worker.ts` | POST. Input `{ libraryItemId: number }`; output `{ ok: true }`. Deletes the snooze |
| `model/parse-device-day.ts` | `parseDeviceDay(input, now = new Date())`: a real `YYYY-MM-DD` within ±1 day of the server's UTC day (time zones span UTC−12 to UTC+14), else `ValidationError`. Called in `.inputValidator` and again in the handler (validate twice). It takes `now` so tests can inject a clock |
| `model/home-suggestions-query.ts` | `HOME_SUGGESTIONS_QUERY_KEY = ["home-suggestions"]`; `homeSuggestionsQueryOptions(today)` with `staleTime: 0`, `refetchOnMount: "always"`, `refetchOnWindowFocus: true`, default `gcTime` (back-navigation shows cached data, then refetches) |
| `model/use-home-suggestions.ts` | `useQuery` keyed `[…, today]`, with `today` from `useDeviceToday()` (`src/shared/lib/hooks/use-device-today.ts`, which flips at midnight and on tab return). Errors are swallowed as "no section". It subscribes `router.subscribe("onResolved", () => queryClient.invalidateQueries(HOME_SUGGESTIONS_QUERY_KEY))` (see invalidation below). A `select` re-applies the gate (`some(kind !== "SHORT")`) so an optimistic removal can't leave a lone short card |
| `model/use-hide-suggestion.ts` | Not now: optimistic `setQueryData` removal → `hideSuggestionFn` → on success `showUndoToast({ message: "Hidden for 2 weeks", onUndo })`, where `onUndo` calls unhide then invalidates. On failure, restore and show `toast.error(getUserFacingErrorMessage(e))`. Always invalidate afterwards, to fetch the replacement |
| `index.ts`, `CLAUDE.md` | Barrel and slice rules |

- **Auth and ownership:** `requireUserId()` in every fn. Hide and unhide scope the item by `userId` and throw the existing `NotFoundError` for a missing or foreign item, using a `count === 0` check so no P2025 mapping is needed.
- **Invalidation.** Start playing, Put in Up Next, their Undos, Also playing and the Continue panel all end in `router.invalidate()` (`use-set-status.ts:67`, `use-up-next-membership.ts:49`). `router.invalidate()` doesn't touch the QueryClient, so `useHomeSuggestions` listens to the router's `onResolved` event and invalidates the suggestions key. This means **no changes to `useSetStatus` or `useUpNextMembership`**. Changes made on other pages (ownership, rating, evening setting, a followee going private) are picked up by `refetchOnMount: "always"` when Home remounts.
- **Not in the dashboard loader:** server-side rendering has no device day, and keeping suggestions out of the loader also avoids foot-gun #2 (loader plus `.server.ts`).

### 2.7 UI (`widgets/dashboard-page`)

The section lives in the existing Home widget, not a new widget. A new widget composed by `DashboardPage` would be a new widget-to-widget carve-out. Composing features at the widget layer is already the pattern (`ui/continue-panel` uses `useSetStatus`).

| Path | Responsibility |
|---|---|
| `ui/home-suggestions/` | Section. `useHomeSuggestions()`; renders `null` while pending, on error, or for `[]`. `<section aria-labelledby>` with `SectionLabel` "Something else?", and `<ul>` stacked on phone (`flex-col gap-2`), 3 columns from `md` (768 px). Fade-in via the existing `animate-in fade-in` class |
| `ui/suggestion-card/` | One card. Container classes copied from the Also playing row (`rounded-xl border bg-card p-3 shadow-md`); no shared `Card`. The card is a container: with less than 256 px inside, the cover sits above the text instead of beside it, because the desktop sidebar leaves only 152 px per card at 768 px. Cover `GameCover size="xs"`, linked but hidden from assistive tech (`aria-hidden`, `tabIndex=-1`), so the title `Link` to `/games/$slug` is the one accessible link. Reason line; length line only when `kind !== "SHORT"` and `formatEvenings` is non-null. Actions: **Start playing** (`default`, `sm`), **Put in Up Next** (`outline`, `sm`), **Not now** (`ghost`, `sm`), wrapping on desktop. It composes `useSetStatus` (`@/features/manage-library-entry`) and `useUpNextMembership` (`@/features/up-next`) per card, both via barrels, and disables both buttons while either is pending. It returns `null` once the optimistic status is no longer Want or the game is queued, so it leaves immediately |
| `ui/suggestion-card/suggestion-card.utility.ts` | `describeSuggestionReason(reason, timeToCreditsSeconds, eveningMinutes) → { subject: string \| null; phrase: string }`. TASTE gives "You rate {category} games highly". FOLLOWED gives `{subject: name, phrase: "is playing this" / "played this"}`. SHORT gives "A short one: " + the lower-cased `formatEvenings`. The subject is in its own `truncate` span, so a long name ellipsises without cutting the phrase. `title` carries the full sentence |
| `ui/index.ts`, `dashboard-page.tsx` | Render `<HomeSuggestions />` between the Also playing / "Nothing playing right now" block and `<ComingSoon>` |

- **No `CoverTint`** on cards. The payload has no hue, and one tinted panel (Continue) per screen is the design rule.
- **Nothing above the section moves** (spec §2.1). On desktop, Coming soon and the counts line move down when the data lands; this is accepted (**Confirmed**: load after Home).

### 2.8 Docs

- `context/product/architecture.md` §3: a paragraph on catalogue categories (genres + themes, marker, writers) and suggestion state (three tables, device-day resolution, advisory lock).
- `CONTEXT.md`: terms "suggestion kind", "device day".
- New slice `CLAUDE.md` files.
- The roadmap is maintained by hand: tick Phase 3 #8 with a note at verify time.

---

## 3. Impact and Risk Analysis

**System dependencies**
- Spec 028 enrichment (`ensureGameEnrichment`, backfill script) and the spec-030 Steam bulk sync Lambda (`EXTERNAL_GAME_FIELDS`, `upsertGamesFromIgdbBatch`).
- Spec 026 statuses and Up Next, and spec 028 evenings (`formatEvenings`, `user.eveningMinutes`).
- Spec 029 release-date model (`releaseDatePrecision`).
- The follow graph and `isPublicProfile`.
- The undo toast (`src/shared/ui/undo-toast.tsx`).

**Risks and mitigations**

| Risk | Mitigation |
|---|---|
| Taste is empty until categories are stored for existing games | Run the backfill (0b) right after 0a deploys. Write-through on game page, add game and Steam sync. The release notes say taste picks start after the backfill |
| Broad categories (Adventure, Indie, Action) dominate reasons | Accepted for now (**Assumption**, see §5): all IGDB genres and themes count, including Indie. Tie-break by average, then count, then name. Revisit after dogfooding |
| SQL rules duplicate TS rules (release, evenings) | Table-driven parity tests: SQL released vs `isUpcomingRelease` (with the one documented divergence), SQL short predicate vs `formatEvenings` over a grid |
| Privacy: a followed-person reason leaks private data | Only `status` and the name are selected; public profiles only, in SQL; the response type can't carry rating, `doneReason` or ownership. Integration tests cover a private followee and a followee's rating |
| A followee's Steam import looks like fresh activity | Bulk sync stamps `statusChangedAt` only for smart-Playing games (played in the last 7 days), which is a truthful signal. Accepted |
| Two tabs open Home at once | Per-user advisory lock + upserts make the resolve idempotent. Integration test with two concurrent calls |
| A client sends a fake day to burn turns | `parseDeviceDay` allows only ±1 day of UTC; `today` is monotonic per user |
| Home does a daily write via a POST from `useQuery` | Idempotent within a day. Integration tests call the worker, not the fn (foot-gun #8) |
| Desktop shift when the section loads | Accepted (owner); below the fold on phone |
| Legacy `Genre`/`GameGenre` rows | Ignored until replaced (marker gate); `skipDuplicates` + warn on collisions. Pre-deploy count query |
| The Lambda bundle needs the new Prisma client | Migration deploys before the Lambda code deploy (existing `deploy.yml` order) |
| A replacement keeps its used turn after an Undo | Matches the spec ("a replacement uses up its turn"); minor unfairness accepted |

---

## 4. Testing Strategy

**Unit (Vitest, jsdom / node, Prisma mocked):**
- `parseDeviceDay`: format, ±1-day boundaries, injected clock.
- `describeSuggestionReason`: each reason shape, "is playing" vs "played", one evening / about N evenings, no length for unknown.
- `getGameCategories` schema parsing, and the missing-game → empty mapping.
- `useHideSuggestion`: optimistic removal, toast after the server ack, restore on failure.
- Component tests (`elements`/`actions` maps, given/when/then, user-observable behaviour):
  - `suggestion-card`: reason and length lines, links, each action, Up Next full keeps the card, Not now shows "Hidden for 2 weeks".
  - `home-suggestions`: `[]` and short-only render nothing; three items in order under "Something else?"; hiding the last lead hides the section while the toast stays.
  - Dashboard DOM order: Also playing → Something else? → Coming soon.
- `useHomeSuggestions` refetches after a router invalidation.

**Integration (real Postgres, sequential, workers imported directly):**
- `writeGameCategories`: create, replace links, marker on empty, legacy collision skipped.
- Enrichment step, and `upsertGamesFromIgdbBatch` with categories.
- `resolveHomeSuggestions`, one scenario per functional acceptance criterion in §2.2–2.6:
  - eligibility exclusions;
  - taste threshold (2 vs 3 ratings, average 3.5 vs 4);
  - category tie-break;
  - followed: 10 / 20 / 120 days, private profile, Done wording, no rating fields;
  - short boundary at 3 evenings;
  - dedupe across kinds;
  - gate (short only → `[]`);
  - stable same-day result;
  - next-day rotation and three-day round robin;
  - an unopened day uses no turn;
  - replacement after start / not owned / snooze;
  - private-profile removal mid-day;
  - hidden all day after a hidden first visit;
  - Undo of snooze and of start restores the original;
  - snooze 13 vs 14 days;
  - concurrent resolves.
- Parity tests: released rule vs `isUpcomingRelease`; short predicate vs `formatEvenings`.
- Hide / unhide `NotFoundError` for a foreign item.

**Manual / review:** the owner phone-first pass via `scripts/design-review` (slice 4). Backfill coverage output checked after 0b.

---

## 5. Assumptions (not yet confirmed by the owner)

- **Assumption:** every IGDB genre and theme counts toward taste, including broad ones such as Indie and Adventure. Alternative: exclude a short denylist.
- **Assumption:** categories are fetched once per game (null-only marker). A later IGDB rename or recategorisation is not picked up.
- **Assumption:** there is no on-Home enrichment top-up for games missing categories. Gaps heal on the next game-page view or backfill rerun, which keeps IGDB off the Home path.
- **Assumption:** a game with no release date and no precision (pre-029 row) counts as **not released**. This is stricter than `isUpcomingRelease`, per spec §2.2.
- **Assumption:** a same-day replacement never takes a game already shown today for another kind, so later kinds don't reshuffle.

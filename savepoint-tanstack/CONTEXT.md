# savepoint-tanstack — Context & DAL Terminology

> Companion to [CLAUDE.md](./CLAUDE.md). CLAUDE.md is the rule book; this file is the dictionary the rules speak in. When a rule says "loader-direct read" or "UX-hint query," look here for the definition.

## Why this file exists

The FSD layer map and import rules in CLAUDE.md describe **where** code goes. This file describes **what concepts** the layers contain, so future slices don't re-litigate the same architectural questions:

- "Does this need a feature server fn?"
- "Where does the privacy check live?"
- "Is this a UX hint or an enforcement gate?"

Definitions here are stable. Rules in CLAUDE.md may evolve. If a rule changes, update both files in the same commit.

## DAL concepts

### Loader-direct read

---

A TanStack Start route `loader` that composes one or more `entities/*/api/` queries with **no** `features/*/api/` server fn between.

**Required when:** the route's read has no consumer outside the loader itself — no client component invokes it via `useServerFn`, no other server fn composes it, no `beforeLoad` guard reads it. The result is consumed only by the route component that owns the loader.

**Canonical shape:**

```ts
export const Route = createFileRoute("/_authed/profile")({
  loader: async () => {
    const userId = await requireUserId();
    const [profile, stats] = await Promise.all([
      getProfileById(userId),
      getLibraryStats(userId),
    ]);
    return { profile, stats };
  },
  component: ProfilePage,
});
```

**Trade-off accepted:** loaders carry composition logic — even non-trivial `Promise.all` of N reads — when the result is only consumed by that one route. The win is no empty `features/<name>/` shells whose sole job is to wrap entity queries.

**Counter-indication:** if the composition becomes complex enough that _the entity layer_ is the right home (e.g., a privacy gate, a status materialization rule), push the logic into a deeper entity query, not into a feature.

**Known bundler caveat (TanStack Start v1 + Vite `import-protection`).** The canonical shape above breaks at runtime when the route is preloaded on the client (default `preload: "intent"` triggers on hover). Top-level `.server.ts` imports in a route file are not stripped from the client bundle by TanStack Start's route-extractor, so the protection plugin denies them and the preload promise never resolves — the entire app hangs on hover. Imports inside a `createServerFn().handler(...)` body **are** stripped, because the plugin replaces the body with an RPC stub on the client build.

Until the extractor learns to strip loader-only imports (or until we drop hover preload), a route whose loader needs server-only modules must wrap that work in a `createServerFn` exported from a non-`.server.ts` file (mirroring `getProfileSettingsFn`). The route file then imports only the server-fn value, which is client-safe. This server fn is loader-only and would, by the strict rule, not exist; the bundler reality is the only justification for it. Mark such fns with a brief comment referencing this caveat. The rule itself remains correct as the target architecture — only the canonical shape's literal `import { x } from "./x.server"` line is currently the foot-gun.

See [CLAUDE.md → File naming: `.server.ts` is a bundler boundary, not a runtime tag](./CLAUDE.md#file-naming-serverts-is-a-bundler-boundary-not-a-runtime-tag) for the broader rule: `createServerFn`-wrapped modules must NOT use the `.server.ts` suffix; only genuinely server-only modules (DB clients, BA instance, entity queries) do.

### Feature server fn

---

A `createServerFn` exported from `features/<name>/api/`. Required **iff at least one consumer is not a route loader**.

Non-loader consumers:

- Client components calling via `useServerFn` (mutations, refetches, optimistic UI).
- Other server fns that need the unit as a building block.
- Route `beforeLoad` guards (which run before the loader's data context).

If the only consumer is a route loader, the call is a [loader-direct read](#loader-direct-read), not a feature server fn. There is no escape hatch for "the composition is large" — large composition that doesn't have a non-loader consumer is still a loader-direct read.

**Handler shape:**

```ts
export const fooFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => fooSchema.parse(data))
  .handler(async ({ data }): Promise<Foo> => {
    const parsed = fooSchema.parse(data); // re-parse — see below
    const userId = await requireUserId();
    // ...delegate to entity queries with `parsed`...
  });
```

**Why the handler re-parses.** TanStack Start runs `.validator` only on cross-network requests. Programmatic callers — other server fns, tests, and the test harness invoking `fooFn({ data })` directly — bypass the validator entirely. The handler's own `parse` is the only validation those call paths see. The redundancy is structural: each `parse` covers a different call path, and removing either one creates a hole.

Handlers never branch on whether they're under test. They never catch `getRequest()` to provide a stub fallback — that workaround belongs in the test harness, not in production handler code.

### Privacy invariant

---

A rule about _who_ may read an entity, owned by the entity query layer — not by feature handlers, not by route guards.

Canonical example: a `User` row is publicly readable only when `isPublicProfile = true`. The query that powers `/u/$username` lives at `entities/profile/api/get-public-profile.server.ts` and throws `NotFoundError` for **both** "row missing" and "row exists but private." Callers (loaders, server fns, route guards) cannot distinguish the two cases — by design.

**Why entity-owned:** privacy is a property of the data, not of the surface that displays it. Putting the gate in a feature handler means a future surface can forget it. Putting it in the entity query means every reader inherits it.

**Test placement:** privacy invariants are exercised in the entity's integration test (`*.integration.test.ts`), not in the feature/route layer.

### Profile visibility

---

The one rule for "may viewer V see user T's stuff?" (profile, library, activity, followers, following): **visible to the owner, and to everyone else only when `isPublicProfile = true`**. It lives in [`src/shared/lib/profile-visibility.server.ts`](./src/shared/lib/profile-visibility.server.ts) because entities may not import sibling entities, yet `profile`, `follow` and `activity-feed` all need it. Callers never re-test `isPublicProfile` or `viewerId === targetId` themselves.

- `isProfileVisible(profile, viewerId?)` — pure, for callers that already loaded the row (`getPublicProfile` throws `NotFoundError` when it is `false`).
- `isProfileVisibleById(targetUserId, viewerId?)` — same rule, reads the row (owner short-circuits without a read; a missing user is not visible). Used by follower/following lists and counts and `getActivityForUser` (each returns empty/`0` when hidden), and by `followUserWorker` (a follower may only follow a profile visible to them, so private and missing targets are the same `NotFoundError`).
- `publicProfilesOnly` — Prisma `where` fragment for **list membership**, a stricter rule than visibility: only public accounts are listed on someone's followers / following even on the owner's own lists. The one place that cannot use the fragment is `getActivityFeedForViewer`'s raw SQL (`u."isPublicProfile" = true` on the followee join), which applies the same list-membership rule.

**Test placement:** the rule itself is unit-tested next to the module; each surface keeps an integration test for its hidden/empty outcome.

### UX-hint query

---

A query whose purpose is **interactive UI feedback, not enforcement**. Lives in `entities/<noun>/api/` like any other read, but is named to signal intent.

Canonical example: `getUsernameAvailability(username)` powers the live hint as the user types in the settings form. It does **not** gate `updateProfile`. Enforcement is the database unique index, surfaced once by the entity update path translating Prisma's `P2002` to `ConflictError`.

**Naming convention:** query-shaped verbs — `getXAvailability`, `checkXHint`, `previewX`. Never appears as a precondition check inside a feature server fn handler — that would re-introduce a TOCTOU race the database constraint already closes.

**Rule:** every database-enforced invariant is surfaced in **exactly one place** — the entity query that catches the Prisma error code. Feature handlers do not pre-check.

### Handler helper vs route-guard server fn

---

Two distinct shapes for "I need the signed-in user ID," with different intents:

| Concept              | Module                     | Behaviour                                                                                                                         | Used in                                                                |
| -------------------- | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| **Handler helper**   | `requireUserId()`          | Reads `getRequest()`, calls `auth.api.getSession`, throws `UnauthorizedError` on miss.                                            | Inside `createServerFn` handlers.                                      |
| **Route guard**      | `context.user`             | Root `beforeLoad` caches `getCurrentUserFn` (`currentUserQueryOptions`); `_authed` throws `redirect({ to: "/login" })` when null. | `beforeLoad` of `_authed.tsx`, `/`, `/login`.                          |
| **Low-level reader** | `getServerUserId(request)` | Returns `string \| undefined`. Never throws.                                                                                      | Tests; rare conditional-read paths where "no user" is a normal branch. |

**Rule:** authed feature handlers and authed loaders call `requireUserId()`. They do **not** call `getServerUserId` directly — doing so re-introduces the four-line null-check ritual the helper exists to remove.

## Domain nouns

> _Filled in slice-by-slice as entities arrive. Each entry names the noun, points at its module, and lists invariants that live with it. Today: Profile, LibraryItem, Up Next queue, Game (bring-in, Steam app match), Imported game, Session, Year review (recap year, closed recap, recap handle), Suggestions (suggestion kind, device day). Future: JournalEntry, Follow._

### Profile

---

The publicly-presentable view of a `User`. Distinct from the Better Auth `User` row in that `Profile` selects only display fields (`id`, `name`, `username`, `image`, `isPublicProfile`) and never auth-internal columns.

Module: [`src/entities/profile/`](./src/entities/profile/).

Invariants owned here:

- **Username uniqueness** — enforced by the database unique index on `usernameNormalized`. Surfaced once: `update-profile.server.ts` maps Prisma `P2002` (target = `usernameNormalized`) to `ConflictError`. The UX-hint counterpart is `getUsernameAvailability`.
- **Public-profile privacy** — `getPublicProfile(username)` throws `NotFoundError` when the row is missing _or_ is hidden from the viewer (private and viewer is not the owner). See [Profile visibility](#profile-visibility) and [Privacy invariant](#privacy-invariant).

### LibraryItem

---

A user's relationship to a `Game`: status, rating, platform. `(userId, gameId)` is unique.

Module: [`src/entities/library-item/`](./src/entities/library-item/).

Aggregate currently exposed: `getLibraryStats(userId)` → `{ statusCounts, recentGames, journalCount }`. **Don't add specialized subset queries** whose result is already a field of an existing aggregate (e.g., no `getRecentGames` returning `stats.recentGames`). If the aggregate's shape is wrong, change the aggregate.

### Up Next queue

---

A user's ordered shortlist of at most `UP_NEXT_MAX` (5) library items, stored as `LibraryItem.upNextPosition` (`@@unique([userId, upNextPosition])`). Module: [`src/entities/library-item/api/up-next-queue.server.ts`](./src/entities/library-item/api/up-next-queue.server.ts), the **only** code that writes `upNextPosition`. Its operations take the caller's transaction: `joinQueue`, `leaveQueue`, `moveInQueue`, `restoreQueuePlace`.

Invariants owned here:

- **Contiguous** — positions are exactly `1..N`, no gaps. Leaving, deleting a queued game, or an item turning Playing closes the gap behind it; a restore opens one.
- **Capped** — a sixth game is a `ConflictError` with `code: "UP_NEXT_FULL"`.
- **No Playing game** — joining while Playing is a `ValidationError`; any change that makes a game Playing (status change, undo) leaves the queue.
- **Serialized per user** — every operation takes the per-user advisory lock (`lockUserQueue`) itself. Only a caller that also row-locks a library item (`setLibraryItemStatus`, `restoreLibraryItem`) takes it first, to keep the order user queue, then item row.

Callers that delete a library item call `leaveQueue` before the delete; they never touch `upNextPosition`.

### Game bring-in

---

How an IGDB game becomes a `Game` row. Module: [`src/entities/game/api/bring-games-in.server.ts`](./src/entities/game/api/bring-games-in.server.ts), the **only** code that creates `Game` rows. Four functions:

- `bringGamesIn(payloads)` — many games: creates the missing rows in one insert, returns every game by `igdbId`. **Enrichment is deferred.**
- `bringGameIn(igdbId | payload)` — one game a person is waiting on (the game page, Add, an import): the row, then enrichment **inline**. Looks the id up in IGDB only when the catalogue does not have it.
- `bringSteamGamesIn(steamAppIds)` / `bringSteamGameIn(steamAppId)` — the [Steam app match](#steam-app-match), then the same two, plus recording `Game.steamAppId`.

Invariants owned here:

- **Existing rows are never overwritten** — a curated title, slug or release fields survive every later bring-in.
- **One enrichment policy.** One game is enriched inline by `ensureGameEnrichment`, which waits at most `ENRICHMENT_CAP_MS` (1.5 s) and never fails the call; a slow or failed enrichment is retried the next time the game is brought in singly (page view, Add, import). Many games are never enriched in the loop: the storefront sync would otherwise spend an IGDB call and an image download per game. They are enriched by whichever comes first: a person opening the game, adding or importing it, or `pnpm backfill:enrichment`. Cards render without times or tint until then.
- **Slug collisions** — a new game whose slug belongs to another game is absent from the `bringGamesIn` result and logged; `bringGameIn` throws `ConflictError`.

### Steam app match

---

Which IGDB game a Steam app id is: `matchSteamGamesByAppIds` in [`src/shared/api/igdb/match-steam-games.ts`](./src/shared/api/igdb/match-steam-games.ts), one `/external_games` request (`external_game_source = 1`, `uid = (...)`) however many apps. When several games share an app id the **main game** (`game_type` 0) wins, then the **lowest IGDB id**, whatever order IGDB answers in. A single app is a batch of one: the web import and the storefront sync both reach it through `bringSteamGamesIn`, so they cannot disagree. Apps IGDB cannot place are absent from the result.

`Game.steamAppId` is the catalogue's memory of the match: set once (never overwritten) by `bringSteamGamesIn`, and read by the sync's catalogue-first resolution (`resolveImportedGamesFromCatalogue`, earliest-created game wins if two ever share an id). A manual IGDB pick in the import modal does not record one.

### Imported game

---

A storefront row a user owns but may not have in the library. Module: [`src/entities/imported-game/`](./src/entities/imported-game/). Lifecycle:

- `PENDING` — new. A lookup (the sync's catalogue-first resolution, then `bringSteamGamesIn`; or the web import) sets `gameId` and `lookedUpAt` when the game is found, and only `lookedUpAt` when it is not ("needs a match"). `UNMATCHED` (`markImportedGameUnmatched`, the web import's failed match) means the same thing; every reader treats `PENDING` and `UNMATCHED` as "still to import".
- `MATCHED` — the game is in the user's library. Written **only** by `addImportedGameToLibrary` ([`src/entities/library-item/api/add-imported-game-to-library.server.ts`](./src/entities/library-item/api/add-imported-game-to-library.server.ts)), which adds the library item and marks the row in one transaction. It lives in `library-item` because it needs the Up Next lock and the status-change rules and entities may not import each other; callers pass the matched `gameId` and a status (the web import the user's choice, add-all `calculateSmartStatus`). A game the user already has is left as it is and the row is still marked `MATCHED`. add-all's chunk read (`findImportableRowsInChunk`) leaves such rows out, so the sync's `added` count stays "games this sync added".
- `IGNORED` — dismissed by the user; never looked up, never added.

### Session

---

A Better Auth session. Module: [`src/entities/session/`](./src/entities/session/).

Three callable shapes — see [Handler helper vs route-guard server fn](#handler-helper-vs-route-guard-server-fn) for which to use where.

### Recap year

---

The calendar year a year in review covers, read in the **person's own time zone** (`tz` cookie, persisted as `user.timeZone`), never in server time. Its bounds are `[Ys, Ye)`, the local start of January 1 and of January 1 of the next year, computed in Postgres with `AT TIME ZONE`. `resolveYearReviewAvailability({ year, now, timeZone, accountCreatedAt })` in [`src/entities/year-review/model/availability.ts`](./src/entities/year-review/model/availability.ts) is the one function that decides what a recap year is right now, so the page, Home and Profile cannot disagree:

- `UNAVAILABLE` for a year before 2026, a future year, the current year before local December 1, or an account created after the local end of that year (a December 15 signup does get that year's recap).
- `OPEN` for the current year from local December 1: computed live on every read, nothing stored except `firstOpenedAt` and the game-of-the-year pick.
- `CLOSED` once the local year has passed.

### Closed recap

---

A recap year after its close: a `YearReview` row with `status = CLOSED`, a versioned `jsonb` `content` snapshot and `closedAt`. It copies everything the page shows (titles, covers, full note text, Steam rows), so later status changes, note edits and deletes, and library removals never reach it. Written exactly once by `closeYearReview` in [`src/entities/year-review/`](./src/entities/year-review/), a compare-and-set that is idempotent and first-writer-wins; the writer is either the `year-review-close` Lambda (`closeSource = SCHEDULED`, the Jan 1 to 3 sweep) or the first read of a past year (`READ`, close-on-read). The game-of-the-year pick is the one field still editable after close. Never migrated: an old `content.v` is upcast at read time, and an unknown `v` throws `ValidationError`.

Invariants owned here:

- **Privacy** — `content` holds private note text, so every list, Home and Profile read selects around it; only the owner-gated page read loads it. See [Privacy invariant](#privacy-invariant).
- **Owner-only** — the owner gate matches the address segment only against the viewer's own `usernameNormalized` or `generatedHandle`, so another person's recap, a made-up value and an unavailable year are all one `NotFoundError`.
- **Endings are never aggregated** — `doneOutcome` never feeds a figure, total or label.

### Recap handle

---

The address segment of a person's recap, `/u/<handle>/year-in-review/<year>`: `recapHandle({ username, generatedHandle })` is `username ?? generatedHandle` ([`src/entities/year-review/model/recap-handle.ts`](./src/entities/year-review/model/recap-handle.ts)). `user.generatedHandle` is a stored, unique, database-generated identifier (`gen_random_uuid()::text` default, never supplied by the app) for people who have no username. Every link to a recap (Home, Profile, year switcher) goes through `recapHandle`, so the address switches to the username as soon as one is set, and the old generated address then answers `canonical` and redirects to the username one. The generated handle is never shown on the public `/u/$username` profile route, which looks people up by username only.

### Suggestion kind

---

Why a game is offered in Home's "Something else?" section: `TASTE` (a genre or theme the person rates highly), `FOLLOWED` (a public person they follow is playing it or has finished it) or `SHORT` (at most `SHORT_MAX_EVENINGS` of the person's own evenings long). Module: [`src/entities/suggestion/`](./src/entities/suggestion/); `SuggestionKind` and `KIND_ORDER` are the client-safe parts, the queries are imported by path. `resolveHomeSuggestions` resolves the kinds in `KIND_ORDER` (`TASTE`, `FOLLOWED`, `SHORT`), one pick per kind, never the same game under two kinds.

Invariants owned here:

- **One eligibility rule** — `eligibleBacklogItem` (the shared SQL fragment): Want, owned, not in the Up Next queue, not snoozed, released as of the device day. "Released" is stricter than `isUpcomingRelease`: a game with no release date is not released here.
- **Rotation by turn** — each (library item, kind) has a `SuggestionPick`: today's picks first, then the least recently shown (never shown first), then the oldest added. A row is written only for a game that was actually shown, so a skipped day or a hidden section uses no turn.
- **Short never stands alone** — the section appears only when a kind other than `SHORT` was picked; `useHomeSuggestions` also returns `[]` when only a short one is left (for example after the last lead is hidden optimistically).
- **The reason carries only what the card shows** — a taste category name, or a followed person's name and `PLAYING` / `DONE`; no rating, `doneReason` or ownership has a field to ride in. Only public profiles count.
- **Hiding is a snooze** — `snoozeSuggestion` writes `SuggestionSnooze.hiddenUntil` as the device day + `SNOOZE_DAYS` (14); it is never a `LibraryItem` column, because `LibraryItem.updatedAt` drives the library sort and the Home Playing order. A missing or foreign item is a `NotFoundError`.

### Device day

---

The calendar day on the person's own clock, as a `YYYY-MM-DD` string. `useDeviceToday()` ([`src/shared/lib/hooks/use-device-today.ts`](./src/shared/lib/hooks/use-device-today.ts)) reads it on the device and again when the tab becomes visible; server rendering and hydration see the UTC day instead, so a request that depends on the true device day waits for hydration (`useHomeSuggestions` does). Every consumer that sends it to the server goes through `parseDeviceDay` ([`src/features/home-suggestions/model/parse-device-day.ts`](./src/features/home-suggestions/model/parse-device-day.ts)), which accepts only a real date within one day of the server's UTC day (time zones span UTC-12 to UTC+14), otherwise a `ValidationError`; it runs in the server fn's validator and again in its worker.

Invariants owned here:

- **A string end to end** — SQL receives `YYYY-MM-DD` and casts `::date`, and reads dates back `::text`. A JS `Date` in the loop shifts a day with the server's time zone.
- **Monotonic per person** — `SuggestionDay.day` only moves forward: the resolving day is `max(deviceDay, SuggestionDay.day)`, so a second device in a western time zone cannot reopen yesterday.
- **Resolved once a day** — the first visit of a device day chooses the picks and records `SuggestionDay.sectionShown`; later visits that day return the same ones, replacing only a pick that is no longer eligible.

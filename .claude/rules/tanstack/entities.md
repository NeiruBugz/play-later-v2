---
description: Rules for the FSD `entities/` layer in savepoint-tanstack (domain queries + display UI)
paths:
  - "savepoint-tanstack/src/entities/**/*"
---

# Rules — `entities/` layer

Domain nouns. Each entity has `api/` (server-only queries that throw
`AppError`), `model/` (types + schemas), `ui/` (display-only components).
Entities compose `shared/` only.

## Rules

### Queries (`api/`)

- ~~**Rule:** every Prisma-calling query ends in `.server.ts`. **Why:** bundler boundary (foot-gun #1) — `.server.ts` is enforced as no-client-import.~~ — superseded 2026-12-29 (shared core, PR #431):
- **Rule:** every Prisma-calling query in the app ends in `.server.ts`. Library, journal, IGDB-mapping, year-review and suggestion logic lives in `@continue/core` and takes `db` as its first argument; the entity `.server.ts` file is a thin adapter that passes `prisma` and re-exports core types. **Why:** bundler boundary (foot-gun #1) for app code; one implementation shared by the web app and the future MCP service (see [`core.md`](../core.md), foot-gun #14).
- **Rule:** every query throws an `AppError` subclass; raw `throw new Error` is forbidden except in defensive invariant checks (e.g., exhaustiveness assertions). **Why:** uniform error surface for callers and route error boundaries. See [`errors.md`](./errors.md).
- **Rule:** Prisma error mapping happens at the entity layer, narrowly scoped via `error.meta?.target`. Each unique constraint is translated to `ConflictError` in **exactly one place**. **Why:** single source of truth; features don't pre-check.
- **Rule:** privacy invariants are encoded inside the entity query that throws `NotFoundError` for both "missing" and "denied". **Why:** prevents enumeration attacks; prevents callers from accidentally exposing the distinction.
- **Rule:** "can viewer V see user T's stuff?" is answered only by `shared/lib/profile-visibility.server.ts` (`isProfileVisible`, `isProfileVisibleById`, `publicProfilesOnly`). Never re-test `isPublicProfile` or `viewerId === targetId` in an entity, worker or SQL `WHERE`. **Why:** the rule was re-decided in six places before; entities cannot import each other, so it lives in `shared/lib`. See CONTEXT.md "Profile visibility".
- **Rule:** UX-hint queries (e.g., `getUsernameAvailability`) carry a docstring stating they are NOT for enforcement. **Why:** prevents misuse as a precondition in feature handlers.
- **Rule:** no specialized subset queries. If query B's result is a field of aggregate A's result, delete B and read from A. **Why:** avoids "god aggregate vs. tiny query" drift.
- ~~**Rule:** ownership checks are two-step: `findUnique({ id })` + `if (row.userId !== userId) throw NotFoundError(...)`. **Why:** features can render correct copy ("not found" vs. "forbidden") while entities throw uniformly.~~ — superseded 2026-12-16 (architecture-review bug fixes):
- **Rule:** ownership checks are owner-scoped: look the row up or write it `where: { id, userId }` and throw `NotFoundError` when nothing matches (map `P2025` via `mapP2025ToNotFound` on update/delete). Never throw `UnauthorizedError` for someone else's row. **Why:** "missing" and "someone else's" must be indistinguishable (privacy invariant), and a single scoped call is atomic. `UnauthorizedError` means "no session" only.
- **Rule:** query functions are async even when not awaiting anything. **Why:** signature consistency at the call site.

### Models (`model/`)

- **Rule:** domain types are TS-first (`type X = Prisma.<X>WithRelations`); Zod is for input validation or genuine schema metadata only. **Why:** Prisma owns the shape; doubling with Zod creates drift.
- **Rule:** status taxonomies and enum-like shapes live in `model/<noun>.ts` with the label-resolver colocated. **Why:** one place to extend the taxonomy + its label.

### Up Next queue

- **Rule:** `LibraryItem.upNextPosition` is written only by `entities/library-item/api/up-next-queue.server.ts` (`joinQueue`, `leaveQueue`, `moveInQueue`, `restoreQueuePlace`). Anything that deletes a queued item calls `leaveQueue` first. **Why:** the lock, cap, gap-closing and Playing-exclusion rules live in one place; see CONTEXT.md "Up Next queue".

### Game bring-in and imported games

- **Rule:** `Game` rows are created from IGDB data only by `entities/game/api/bring-games-in.server.ts` (`bringGamesIn`, `bringGameIn`, `bringSteamGamesIn`, `bringSteamGameIn`). Never `prisma.game.create` or hand-roll an upsert from an IGDB payload. Many games are brought in without enrichment; one game a person waits on is enriched inline. **Why:** one place owns the enrichment policy and the Steam match rule; see CONTEXT.md "Game bring-in" and "Steam app match".
- **Rule:** a Steam app id maps to an IGDB game only through `matchSteamGamesByAppIds` (reached via `bringSteamGamesIn`). Never a second matcher with its own query or tie-break. **Why:** the web import and the sync disagreed about which game an app was.
- **Rule:** `ImportedGame.igdbMatchStatus = MATCHED` is written only by `entities/library-item/api/add-imported-game-to-library.server.ts`, which also adds the library item in the same transaction. **Why:** "matched" means "in the library"; the web import and add-all share one rule. See CONTEXT.md "Imported game".

### UI (`ui/`)

- **Rule:** entity UI is display-only — no mutations, no `useServerFn`, no event handlers (beyond navigation `<Link>` clicks). **Why:** mutation surfaces belong in features.
- **Rule:** entity UI lives in `entities/<noun>/ui/<component>/` with the one-folder-per-component shape. **Why:** parent CLAUDE.md convention.

### ID validation

- **Rule:** never `z.string().cuid()` for user IDs or session IDs. Use `z.string().min(1)`. **Why:** Better Auth emits 32-char nanoids, not cuids.

## Documented exceptions

### Session entity (`entities/session/api/`)

`entities/session/api/*.ts` may contain `createServerFn` wrappers (without `.server.ts` suffix) — specifically `getCurrentUserFn` (~~`requireUserIdOrRedirectFn`~~, ~~`getCurrentUserIdFn`~~ removed: guards now read `context.user` from the root `beforeLoad`, which caches `currentUserQueryOptions`). This is the documented architectural carve-out: session is the access ticket, not a domain entity. See [`../../../savepoint-tanstack/CONTEXT.md`](../../../savepoint-tanstack/CONTEXT.md).

## See also

- [`errors.md`](./errors.md) — `AppError` catalog + single-seam mapping
- [`server-fns.md`](./server-fns.md) — `.server.ts` discipline
- [`../../../savepoint-tanstack/CONTEXT.md`](../../../savepoint-tanstack/CONTEXT.md) — vocabulary (privacy invariant, UX-hint query, etc.)

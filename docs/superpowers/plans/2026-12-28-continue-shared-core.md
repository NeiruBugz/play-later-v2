# Continue? Shared Core Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the current Continue? app and workers using a private package that a future AWS MCP service can consume independently.

**Architecture:** Build ESM and declarations from a single generated Prisma client and shared domain modules. Runtime adapters own identity, connections, logging and transport. Core owns authorization at the data boundary, validation and transactions.

**Tech Stack:** pnpm 10.11.0, TypeScript, Prisma 7.10.1, PostgreSQL, Vitest, TanStack Start, Vite, Lambda build scripts, GitHub Actions.

**Spec:** [Approved stage 1 design](../specs/2026-12-28-continue-shared-core-design.md)

## Global Constraints

- Private `@continue/core` via `workspace:*`. No registry publication, app imports in core or runtime source-tree dependency.
- No product, permission, database schema or migration changes. Keep one migration owner under savepoint-tanstack/prisma.
- No MCP server, new historical editing, OAuth, UI or infrastructure work in this stage.
- Follow [app instructions](../../../savepoint-tanstack/AGENTS.md) and matching rules before editing. Run pnpm from the repository root. Use local PostgreSQL only. No external sync.
- Preserve all web signatures, error identities, undo results, public/private distinctions, transaction locks and time-zone rules. Keep browser imports free of database runtime code.

## Review Focus

1. A second user with a valid game or entry ID must never see or change the owner's private data.
2. A clean worker deployment must resolve generated client code without a workspace checkout.
3. Concurrent adds must converge on one item, and entering Playing must create only one play per transition.
4. Editing or deleting a timed note must preserve the current play total even when the session record changes.
5. A New Year's Eve session near midnight must belong to the user's local year.

---

## File map and test protocol

Paths below use A = `savepoint-tanstack`, E = `savepoint-tanstack/src/entities`, I = `savepoint-tanstack/test/integration`, C = `packages/core`. Each named module below maps from E/<entity>/api/<name>.server.ts to C/src/<domain>/<name>.ts. Keep original paths as thin adapters. Use C/src/<domain>/index.ts for named exports under `@continue/core/<domain>`. Do not export internals through a root barrel.

For tasks 2–7 first run the named existing suites against the old implementation. Add fixtures to the named test files using their current seed helpers. Run the new assertions against the adapter to capture baseline behavior, then import the new package export directly and run again. Expect the missing export to fail before moving code. After extraction run both paths with separately seeded equivalent data. Compare normalized values excluding generated IDs and timestamps where appropriate. Never run a mutation twice on the same fixture unless testing repetition.

For every operation below the core signature is the original exported signature with `db: PrismaClient` prepended, except pure functions and existing database/transaction-first functions, which keep their signatures. Use `import type` for client types. Original adapters pass their existing Prisma singleton and the trusted actor from the server. Keep shared exceptions in one dependency-free module re-exported by the app. Rebuild with `pnpm --filter @continue/core build` before each green run. Stage only the task paths, check `git diff --cached --check`, and commit separately. Reference the spec path in the first implementation commit body.

### Task 1. Package build and generated client

**Files:** pnpm-workspace.yaml, pnpm-lock.yaml, .gitignore, A/package.json, A/prisma/schema.prisma, A/src/shared/lib/db.server.ts, A/tsconfig.lambdas.json, A/scripts/build-lambdas.mjs, C/{package.json,tsconfig.json,src/db.ts,test/import.mjs}, .github/workflows/{pr-checks-tanstack,deploy}.yml.

**Interface:** `@continue/core/db` exports the generated PrismaClient, Prisma namespace and model types. A separate `@continue/core/enums` exports runtime enums without importing the database client.

- [ ] In C/test/import.mjs use Node strict assertions. Run `node packages/core/test/import.mjs` without app configuration and expect module resolution failure.

```js
import assert from 'node:assert/strict'
import { PrismaClient } from '@continue/core/db'
import { LibraryItemStatus } from '@continue/core/enums'
assert.equal(typeof PrismaClient, 'function')
assert.equal(LibraryItemStatus.PLAYING, 'PLAYING')
```

- [ ] Register C and the app dependency. Pin runtime and build dependencies to workspace versions and regenerate the lockfile. Set private ESM package exports to dist JS and declarations. Compile via `tsc -p tsconfig.json` with NodeNext, declaration output, rootDir src, outDir dist and .js relative imports. Ignore C/dist and C/src/generated. Set Prisma generator output to `../../packages/core/src/generated/prisma` with JS import extensions. Leave datasource and models untouched.
- [ ] Run `git grep -n 'shared/lib/prisma' -- savepoint-tanstack`. Replace generated client, type, enum, mock and tooling paths together. Preserve the unrelated handwritten A/src/shared/lib/prisma.ts helpers. Keep pool creation in A. Ensure worker bundling includes core and generated runtime modules.
- [ ] Make A's `prisma:generate` run generation followed by core build. Use it before dev, build and build:lambdas. Provide C's `dev` script for tsc watch alongside Vite. Extend PR path filters to include packages/core/** and root package.json. Generate before typechecking and run the Node import check in CI. Ensure core-only changes trigger affected worker builds in deploy.yml without triggering Terraform by themselves.
- [ ] Run `pnpm install --frozen-lockfile`, `pnpm --filter savepoint-tanstack prisma:generate`, the Node test, then app typecheck, build, build:lambdas and smoke:lambdas. Expect exit 0 and one generated client. Commit `build: compile private core and share the Prisma client`.

### Task 2. Library reads and enforcement boundary

**Files:** E/library-item/{model/types.ts,api/get-library.server.ts,api/get-library-status-counts.server.ts}, A/src/shared/lib/errors.ts, C/src/{errors.ts,library/types.ts,library/get-library.ts,library/get-library-status-counts.ts,library/index.ts}, I/get-library.integration.test.ts, A/{vitest.config.ts,eslint.config.mjs}.

**Interface:** `getLibrary(db: PrismaClient, userId: string, filters: GetLibraryFilters): Promise<GetLibraryResult>`. Preserve the current result projection and filters.

- [ ] Seed one private library item for Alice and none for Bob. Add `expect(await getLibrary(db, bob.id, {})).toEqual({ items: [], total: 0 })` and `expect((await getLibrary(db, alice.id, {})).total).toBe(1)`. Run `pnpm --filter savepoint-tanstack test:integration get-library` for red.
- [ ] Move query and count logic, shared projections and relevant errors. Scope page rows and totals to the trusted actor. Keep browser-only types separate. Enforce no app, alias, framework or transport imports from C via lint and a failing forbidden-import fixture. Add C/src to Vitest coverage with external paths enabled, excluding generated files. Resolve core source in tests with explicit subpath mappings while production smoke tests import dist.
- [ ] Run the same integration command and app lint. Check coverage includes the moved query. Confirm the forbidden fixture is rejected and a type-only consumer passes. Commit `refactor: share user-scoped library reads`.

### Task 3. IGDB lookup and adding a game

**Files:** A/src/shared/api/igdb/{queries,query-builder,schemas,search,get-game-by-id}.ts, C/src/igdb/{queries,query-builder,schemas,index}.ts, E/library-item/api/{add-game-to-library,undo-add-game,get-library-items-by-igdb-ids}.server.ts, matching C/src/library modules, I/core-add.integration.test.ts and A/src/shared/api/igdb/query-builder.unit.test.ts.

**Interface:** `escapeIgdbString(value: string): string`, `addGameToLibrary(db: PrismaClient, userId: string, gameId: string, options?: AddGameToLibraryOptions): Promise<AddGameToLibraryResult>`.

- [ ] Exercise quoted and backslash titles with the existing query-builder fixtures. Seed a game outside the library. Run two concurrent adds for the same actor and game via Promise.all. Assert `expect(results.map(r => r.created).sort()).toEqual([false, true])` and `expect(new Set(results.map(r => r.item.id)).size).toBe(1)`. Run `pnpm --filter savepoint-tanstack test:integration core-add` for red.
- [ ] Extract pure search query composition, response schemas and existing game mapping only. Preserve the current unnormalized name. Keep queryIgdb, credentials and HTTP in A. Move lookup, add and undo with the existing unique-conflict handling. Leave Steam import orchestration in A.
- [ ] Repeat core-add and run `pnpm --filter savepoint-tanstack test:unit src/shared/api/igdb`. Expect duplicate and mapping cases to pass. Commit `refactor: share discovery mapping and library additions`.

### Task 4. Queue and playthrough lifecycle

**Files:** E/library-item/api/{up-next-queue,add-to-up-next,move-in-up-next,remove-from-up-next,set-library-item-status,set-done-outcome,save-done-follow-up,set-rating,restore-library-item}.server.ts, matching C/src/library modules, E/game/api/get-ended-plays.server.ts, C/src/library/get-ended-plays.ts, I/{library-status-core,set-library-item-status}.integration.test.ts.

**Interface:** `setLibraryItemStatus(db: PrismaClient, userId: string, id: number, to: LibraryItemStatus, doneOutcome?: DoneOutcome): Promise<SetLibraryItemStatusResult>`. Keep transaction helpers on their current transaction client.

- [ ] Queue two items. Start the first, repeat Playing, finish and restart. Assert `expect(plays.map(p => p.kind)).toEqual(["FIRST", "REPLAY"])`, `expect(plays.filter(p => !p.finishedAt)).toHaveLength(1)` and `expect(second.upNextPosition).toBe(1)` after reloading. Verify undo against the saved snapshot. Run `pnpm --filter savepoint-tanstack test:integration library-status up-next restore-library` for red.
- [ ] Move the named operations with queue locks, ordering, numbered plays, closing and undo inside existing transactions. Retain ownership checks and rating validation. Keep only existing play operations in scope.
- [ ] Repeat the command and run `pnpm --filter savepoint-tanstack test:integration done-follow-up-and-prompts spec-026-acceptance/up-next-queue`. Check test discovery and passing results. Commit `refactor: share queue and playthrough transitions`.

### Task 5. Journal privacy and time

**Files:** E/journal-entry/api/{create-journal-entry,update-journal-entry,delete-journal-entry,get-journal-entry-by-id,get-journal,get-latest-session-dates}.server.ts, E/journal-entry/model/types.ts, matching C/src/journal modules and types.ts, I/{update-journal-entry,journal-entry-by-id}.integration.test.ts.

**Interface:** `createJournalEntry(db: PrismaClient, userId: string, input: CreateJournalEntryInput): Promise<JournalTimelineEntry>`, `updateJournalEntry(db: PrismaClient, userId: string, entryId: string, input: UpdateJournalEntryInput): Promise<JournalTimelineEntry>`, `deleteJournalEntry(db: PrismaClient, userId: string, entryId: string): Promise<void>`.

- [ ] Seed an open play with zero minutes. Create a 30-minute note, change to 45 and delete. Reload after each step. Assert `expect(totals).toEqual([30, 30, 30])` and `expect(entry.playthroughId).toBe(play.id)`. Before deletion assert `await expect(deleteJournalEntry(db, bob.id, entry.id)).rejects.toBeInstanceOf(NotFoundError)` and verify the owner's note is intact. Run `pnpm --filter savepoint-tanstack test:integration journal` for red.
- [ ] Move projections, visibility filters, author checks and write transactions. Preserve TIME_NEEDS_GAME, text-only notes and sessions without an open play. Do not adjust totals on edit/delete or write Steam minutes.
- [ ] Repeat journal integration tests including private lookups, timeline and no-game validation. Commit `refactor: share journal operations and session accounting`.

### Task 6. Year facts and calculations

**Files:** E/year-review/api/load-year-facts.server.ts, E/year-review/model/{year-facts.type,build-year-review,local-day,activity-events,build-months,build-highlights,build-carried,rank-most-evenings}.ts and their pure dependencies, C/src/analytics/ equivalents, E/year-review/model/build-year-review.test.ts, I/core-year.integration.test.ts.

**Interface:** `loadYearFacts(db: YearFactsDb, input: LoadYearFactsInput): Promise<YearFacts>`, `buildYearReview(facts: YearFacts, options: BuildYearReviewOptions): YearReviewContentV1`.

- [ ] Seed a session at 2027-01-01T00:15:00Z. Assert `expect(localYearOf(instant, "America/New_York")).toBe(2026)` and `expect(localYearOf(instant, "UTC")).toBe(2027)`. Compare actor-scoped facts on both sides of the boundary with existing fixtures, keeping Steam and journal sources separate. Run `pnpm --filter savepoint-tanstack test:integration core-year year-review-close` for red.
- [ ] Move facts SQL, zone helpers and pure calculations. Retain the existing injected query client. Keep persistence of closed reviews, profile visibility and page formatting in A. Use a browser-safe export for any shared pure date utilities consumed by UI.
- [ ] Repeat integration tests and run `pnpm --filter savepoint-tanstack test:unit build-year-review`. Expect unchanged content and correct local year. Commit `refactor: share year facts and review calculations`.

### Task 7. Owned backlog recommendations

**Files:** E/suggestion/api/{eligibility.sql,turn-order.sql,find-followed-candidate,find-short-candidate,find-taste-candidate,resolve-home-suggestions,snooze-suggestion}.server.ts, matching C/src/suggestions modules, I/suggestion/{eligibility,turns,concurrency}.integration.test.ts.

**Interface:** `resolveHomeSuggestions(db: PrismaClient, userId: string, deviceDay: string): Promise<HomeSuggestion[]>`.

- [ ] Reuse I/suggestion/seed.ts for a mix of owned, unowned, snoozed and already playing games. Assert `expect(picks.length).toBeLessThanOrEqual(3)` and `expect(picks).toEqual(expectedAdapterPicks)` from equivalent fixed-day fixtures with the same IDs. Check existing reason fields and exclusions. Run `pnpm --filter savepoint-tanstack test:integration suggestion/` for red.
- [ ] Move existing candidate selection, eligibility, snoozing and turn rules with the per-user advisory lock. Preserve the device day parameter and current reason payloads. Keep home UI actions in A.
- [ ] Repeat the suggestion suite including concurrent calls, followed, taste and short cases. Commit `refactor: share owned backlog suggestions`.

### Task 8. Prove independent delivery

**Files:** C/test/import.mjs, A/scripts/smoke-lambda-bundle.mjs, .github/workflows/pr-checks-tanstack.yml, README.md.

**Interface:** built package exports and packaged Lambda handlers, without workspace source access.

- [ ] Extend import.mjs to dynamically load each server subpath (db, library, igdb, journal, analytics, suggestions) and assert `assert.equal(typeof library.getLibrary, "function")`. Add an isolated worker smoke fixture that copies only the deployment artifact into a temporary directory outside the repository. Run `pnpm --filter savepoint-tanstack smoke:lambdas` with a fixture missing a required handler dependency and confirm a module-resolution failure. Keep this negative control separate from real artifacts.
- [ ] Run the same isolated smoke on real bundles in CI. Ensure core modules are bundled or shipped with dependencies. Fail CI if the browser build contains PrismaClient runtime or the PostgreSQL adapter. Document local generation, parallel watch commands, migration ownership and the rollback procedure.
- [ ] From a clean checkout with local test configuration run frozen install, generation, core build and Node smoke. Start `pnpm --filter savepoint-tanstack dev`, verify the app responds on port 6060 and stop it. Run each app script below from the root and require exit 0.

```sh
for script in typecheck lint format:check test:coverage build build:lambdas smoke:lambdas; do
  pnpm --filter savepoint-tanstack run "$script" || exit 1
done
git diff --check
```

- [ ] Review coverage of moved code, import boundaries, the complete branch diff and unchanged migration history. Commit `test: verify standalone core and worker delivery`.
- [ ] Before rollout verify an authorized Vercel preview includes the workspace root and rebuilds on a core-only change. Record preview evidence or flag the outstanding check if external sync has not been authorized. Revert a failing artifact or extraction commit without reverting data. Design stage 2 separately after stage 1 passes.

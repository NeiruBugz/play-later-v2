# Tasks: Suggestions from the Owned Backlog (spec 032)

Specs: [functional-spec.md](./functional-spec.md) · [technical-considerations.md](./technical-considerations.md). Paths are relative to `savepoint-tanstack/`; section numbers like "tech §2.4" point into the technical spec.

**Every slice ships green:** `format:check`, `lint`, `typecheck`, `test:unit`, `test:integration` (every slice touches server or DB paths), and `build`. Local services come from `docker compose up -d` (Postgres on :6432). The dev server runs on :6060 and signs in with the non-production credentials provider.

**Verification data:** the IGDB/Twitch sandbox may be unreachable from the agent environment (see specs 016/023). Verify tasks therefore seed games, genres, themes, ratings and follows directly in the local database, and never depend on live IGDB, except where a task says otherwise.

---

- [x] **Slice 1: A taste suggestion appears on Home and stays put for the day**
  > Smallest user-visible value. One card under "Something else?" with "You rate {genre} games highly", the game's length, and a link to its page. It is chosen once per device day and rotates by turn. No actions yet. Categories are seeded by hand here; slice 2 makes them real.
  - [x] Add both migrations from tech §2.2 with `prisma:migrate`, additive only:
    - `add_game_categories`: `Game.categoriesFetchedAt`, new `Theme` and `GameTheme`.
    - `add_home_suggestions`: enum `SuggestionKind`, new `SuggestionPick`, `SuggestionDay` and `SuggestionSnooze`, with keys and cascades as specified.
    - Regenerate the client.
    **[Agent: prisma-database]**
  - [x] Create `src/entities/suggestion/` (tech §2.4):
    - `model/suggestion.type.ts` and `model/suggestion.constants.ts`.
    - `api/eligibility.sql.server.ts`: the shared fragment for Want, owned, not in Up Next, not snoozed, and released as of the device day. "Released" uses the stricter no-date rule.
    - `api/find-taste-candidate.server.ts`: the `liked` CTE over genres and themes (≥3 rated, average ≥8; only games with `categoriesFetchedAt` set), best-category tie-break, and the turn-order `ORDER BY … LIMIT 1` with an exclusion list.
    - `api/resolve-home-suggestions.server.ts`: transaction plus `pg_advisory_xact_lock(hashtext('home-suggestions:'||userId))`. It handles a monotonic `today`, the first visit versus later visits via `SuggestionDay`, and pick-row upserts. Taste is the only kind wired so far; the per-kind loop is written so slices 4–5 plug in.
    - `index.ts` (client-safe types only) and the slice's `CLAUDE.md`.
    - Integration tests:
      - the eligibility exclusions (spec §2.2 ACs), including month- and year-precision dates and TBA;
      - taste thresholds (2 vs 3 ratings, average 3.5 vs 4) and the Horror-vs-Platform tie-break;
      - a stable same-day result, next-day rotation, an unopened day using no turn, a monotonic day, and two concurrent resolves;
      - a table-driven parity test of the SQL released rule against `isUpcomingRelease`, pinning the one documented divergence. It lives in a `features/home-suggestions` test so it can import both entities.
    **[Agent: prisma-database]**
  - [x] Create `src/features/home-suggestions/` (tech §2.6):
    - `model/parse-device-day.ts`: injectable clock, ±1 day of UTC, otherwise `ValidationError`.
    - `api/get-home-suggestions-fn.ts` plus `.worker.ts`: POST, validated twice, `requireUserId()`, returns `{ suggestions }`.
    - `model/home-suggestions-query.ts`: `staleTime: 0`, `refetchOnMount: "always"`, `refetchOnWindowFocus: true`.
    - `model/use-home-suggestions.ts`: keyed by `useDeviceToday()`; errors are swallowed; `router.subscribe("onResolved")` invalidates the key; the `select` gate is not needed until slice 5.
    - `index.ts` and the slice's `CLAUDE.md`.
    - Tests: unit tests for `parseDeviceDay`; an integration test for the worker; a hook test that a router invalidation refetches.
    **[Agent: tanstack-fullstack]**
  - [x] Build the Home UI (tech §2.7):
    - `src/widgets/dashboard-page/ui/home-suggestions/`: the section, renders nothing while pending, on error or for `[]`.
    - `ui/suggestion-card/`: cover (hidden from assistive tech) and title link to `/games/$slug`, the reason line, and the length line. No actions yet.
    - `suggestion-card.utility.ts`: `describeSuggestionReason` with the TASTE branch.
    - Render the section in `dashboard-page.tsx` between Also playing / "Nothing playing right now" and Coming soon.
    - Component tests: given/when/then, using the `elements`/`actions` maps.
      - Heading "Something else?".
      - The reason "You rate Horror games highly".
      - The length line "About N evenings", and no length or "unknown" when the length is unknown.
      - Links to the game page.
      - Nothing rendered for `[]`.
      - DOM order: Also playing → Something else? → Coming soon.
    **[Agent: react-frontend]**
  - [x] Verify the slice end-to-end:
    1. Run the full gate.
    2. Start the dev server in the background and record its PID.
    3. Seed a user with three rated Horror games (4, 4.5 and 5 stars) and one owned, released Want Horror game outside Up Next. Set `categoriesFetchedAt` and the `GameTheme` rows directly in SQL.
    4. Drive Home with the Playwright MCP at 390×844 and at 1440×900:
       - "Something else?" sits below Also playing and above Coming soon.
       - The card reads "You rate Horror games highly".
       - At 390×844, the "Continue …?" question and the first Up Next cover are fully visible without scrolling.
       - Reopening Home shows the same card.
       - Tapping the title opens the game page.
    5. Clean up: delete every screenshot and seed script, stop the dev server and browser by their PIDs, and remove the seeded rows.
    **[Agent: testing]**

- [x] **Slice 2: Genres and themes are stored automatically for every game**
  > After this slice, opening a game page, adding a game, a single Steam import or the backfill writes the categories, so taste picks work on real data, not seeded data.
  - [x] Add catalogue category persistence to `src/entities/game/api/` (tech §2.3):
    - `get-game-categories.server.ts`: IGDB `/games` with genre and theme `id`/`name`/`slug`, 10 ids per request. Zod schemas go in `src/shared/api/igdb/`. A game missing from the response maps to empty lists; transport or schema failure throws `UpstreamError`.
    - `write-game-categories.server.ts`, one transaction per batch:
      1. `createMany skipDuplicates` by `igdbId`.
      2. Look up the ids.
      3. Replace the links.
      4. Set `categoriesFetchedAt`.
      5. Skip legacy name/slug collisions, with a warning.
    - Add a third `needsCategories` step to `ensureGameEnrichment`/`ensureGamesEnrichment`, with the same soft-fail, and extend `EnrichableGame`.
    - Write from the payload on the game page in `getGameDetails`: add `genres.slug` and `themes.slug` to `DETAILS_FIELDS`, so no extra IGDB call is made.
    - Tests: unit tests for schema parsing and the missing-game mapping; integration tests for create, link replacement, the marker on empty, the legacy collision skip, the enrichment step, and the game-page write (IGDB mocked).
    **[Agent: tanstack-fullstack]**
  - [x] Extend the backfill (`src/entities/game/api/backfill-game-enrichment.server.ts` + `scripts/backfill-game-enrichment.ts`):
    - Add `categoriesFetchedAt: null` to the selection, plus a "games with categories" coverage line. Pacing stays the same.
    - Update `scripts/README.md` with the pre-deploy Neon check `SELECT count(*) FROM "Genre"` / `"GameGenre"` and the run-after-deploy note.
    - Integration test: a rerun is idempotent and makes no IGDB call for games already checked.
    **[Agent: tanstack-fullstack]**
  - [x] Verify the slice end-to-end:
    1. Run the full gate.
    2. With IGDB mocked at the `shared/api/igdb` boundary in an integration run, show that:
       - adding a game and viewing a game page each store its genres and themes with the marker;
       - a game the catalogue lists with no categories gets the marker and never yields a taste reason (spec §2.7 AC3).
    3. If live IGDB credentials work locally, also run `backfill:enrichment` against the local database and confirm the coverage line. Otherwise record that this check was skipped and why.
    4. Clean up: delete any temporary files and stop any process started, by PID.
    **[Agent: testing]**
  > **Release step (owner, after deploy):** run the pre-deploy count query on Neon, then `pnpm --filter savepoint-tanstack backfill:enrichment` against Neon, and check the coverage output.

- [x] **Slice 3: Games added by the Steam sync get their genres and themes too**
  > Spec §2.7 AC1: a game added by "Also add all games" and never opened can be the taste suggestion. Piggybacks on the existing IGDB request, so no new call.
  - [x] Store categories during the Steam bulk sync (tech §2.3, Steam row):
    - Add `game.genres.id/name/slug` and `game.themes.id/name/slug` to `EXTERNAL_GAME_FIELDS` (`src/shared/api/igdb/match-steam-games.ts`).
    - Add optional `genres`/`themes` arrays to `SearchResponseItemSchema`, normalised to `[]` in `match-steam-games.ts` only.
    - In `upsertGamesFromIgdbBatch`, select `categoriesFetchedAt` and call `writeGameCategories` for payloads with defined arrays whose stored marker is null.
    - The Lambda bundle smoke check must still pass.
    - Integration tests through the `inline` sync transport:
      - a bulk-synced game ends up with categories and the marker;
      - a game already checked is not rewritten;
      - other callers of `SearchResponseItemSchema` are unaffected.
    **[Agent: aws-lambda-backend]**
  - [x] Verify the slice end-to-end:
    1. Run the full gate plus the Lambda bundle build and smoke check.
    2. Run an `inline`-transport sync integration scenario with mocked IGDB `/external_games` returning a Horror game. Then resolve suggestions for a user who rates Horror highly and has that synced game unopened: it is the taste suggestion with "You rate Horror games highly".
    3. Clean up: delete any temporary files and stop any process started, by PID.
    **[Agent: testing]**
  > **Deploy order:** the migration deploys before the Lambda code (existing `deploy.yml` order).

- [x] **Slice 4: Followed-person suggestions ("{name} is playing this" / "played this")**
  - [x] Add `src/entities/suggestion/api/find-followed-candidate.server.ts` and wire it into `resolveHomeSuggestions` as the second kind (tech §2.4–2.5):
    - Query: `JOIN LATERAL` over Follow → public-profile user → the followee's library item for the same game, status PLAYING or DONE, `COALESCE(statusChangedAt, createdAt) >= today − 90`.
    - Name: `COALESCE(NULLIF(name,''), username)`, newest change wins.
    - Select only `status` and the name.
    - Dedupe against the taste pick.
    - Integration tests:
      - 10 days Playing and 20 days Done give the right wording;
      - 120 days is excluded;
      - a private profile is excluded;
      - the newest followee wins;
      - the response has no rating, `doneReason` or ownership fields;
      - a game that qualifies for both kinds appears once, as taste;
      - a followee going private mid-day removes the suggestion on the next resolve.
    **[Agent: prisma-database]**
  - [x] Add the FOLLOWED branch to `describeSuggestionReason`. The subject is in its own `truncate` span so a long name ellipsises without cutting "is playing this", and the `title` attribute carries the full sentence. Unit and component tests cover "Alex is playing this", "Alex played this" (no rating or "finished" text), and the truncation markup. **[Agent: react-frontend]**
  - [x] Verify the slice end-to-end:
    1. Run the full gate.
    2. Start the dev server and record its PID.
    3. Seed a public followee who started a backlog game 10 days ago, and a private followee playing another backlog game.
    4. Drive Home with the Playwright MCP:
       - the card reads "{name} is playing this";
       - nothing mentions the private followee;
       - a very long display name ends in "…" while "is playing this" stays visible.
    5. Clean up: delete screenshots and seed scripts, stop the server and browser by PID, and remove the seeded rows.
    **[Agent: testing]**

- [x] **Slice 5: Short-game suggestions and the "never alone" rule**
  - [x] Add `src/entities/suggestion/api/find-short-candidate.server.ts` and wire it in as the third kind:
    - Predicate: `timeToCreditsSeconds > 0 AND 2*s < 7*60*eveningMinutes`, joined to the user's evening length.
    - The gate: with no TASTE and no FOLLOWED pick on the first visit, write `SuggestionDay(sectionShown=false)`, write no pick rows, and return `[]`. A later visit that day returns `[]`, with no late fill-in.
    - Integration tests:
      - the 3-evening boundary at 105 and 60 minutes;
      - an unknown length never qualifies;
      - short alone gives no section, and stays hidden all day even after a genre becomes highly rated;
      - the three-day round robin over three short games;
      - a grid parity test of the SQL predicate against `formatEvenings`.
    **[Agent: prisma-database]**
  - [x] Add the SHORT branch to `describeSuggestionReason` ("A short one: one evening" / "A short one: about N evenings", lower-cased from `formatEvenings`; no separate length line on short cards). Add the client-side gate `select` (`some(kind !== "SHORT")`) to `useHomeSuggestions`. Unit and component tests cover the wording, no duplicate length line, and short-only → no section. **[Agent: react-frontend]**
  - [x] Verify the slice end-to-end:
    1. Run the full gate.
    2. Start the dev server and record its PID.
    3. Seed a user with a 3-hour backlog game at the default evening length, plus a taste qualifier.
    4. Drive Home with the Playwright MCP:
       - "A short one: about 2 evenings" shows as the third card, after taste.
       - A fresh user with only a short game, on a new device day, sees no section and no message about suggestions.
    5. Clean up: delete screenshots and seed scripts, stop the server and browser by PID, and remove the seeded rows.
    **[Agent: testing]**

- [x] **Slice 6: Start playing and Put in Up Next from a suggestion, with replacement and Undo**
  - [x] Cover replacement in `resolveHomeSuggestions` (tech §2.5 step 4). On a later visit, only kinds with a pick row for today are resolved. Exclude games already chosen in this pass and games with a today row for another kind. A candidate with no today row becomes a replacement and its row is upserted. If no TASTE or FOLLOWED remains, return `[]`, with the marker left `true`. Integration tests:
    - a replacement after the game is started, queued or marked not owned;
    - a replacement never takes another kind's game;
    - an Undo of a start (status back to Want) restores the original in its place and the replacement stops showing;
    - the last lead leaving makes the section disappear.
    **[Agent: prisma-database]**
  - [x] Add the actions to `suggestion-card`:
    - **Start playing** (`default`, `sm`) via `useSetStatus` from `@/features/manage-library-entry`, and **Put in Up Next** (`outline`, `sm`) via `useUpNextMembership` from `@/features/up-next`, both through barrels and both composed at the widget layer.
    - Disable both buttons while either is pending.
    - The card returns `null` once the optimistic status isn't Want or the game is queued.
    - A full Up Next keeps the card and shows the existing "Up Next holds 5 games. Remove one to add this." message.
    - Component tests: start hides the card and shows the Undo message; queue hides the card; a full queue keeps it; no extra question appears with 3 games already Playing.
    **[Agent: react-frontend]**
  - [x] Verify the slice end-to-end:
    1. Run the full gate.
    2. Start the dev server and record its PID.
    3. Seed two taste-qualifying games and an Up Next queue of 3.
    4. Drive Home with the Playwright MCP:
       - Put in Up Next makes the game fourth on the Up Next shelf, and the second taste game replaces it.
       - With the queue at 5, the full message shows and the card stays.
       - Start playing moves the game to Playing and shows the Undo message.
       - Undo brings the original back in its place and removes the replacement.
    5. Clean up: delete screenshots and seed scripts, stop the server and browser by PID, and remove the seeded rows.
    **[Agent: testing]**

- [x] **Slice 7: "Not now" hides a suggestion for 14 days, with Undo**
  - [x] Add `src/entities/suggestion/api/snooze-suggestion.server.ts`:
    - `snoozeSuggestion(userId, libraryItemId, day)` upserts `SuggestionSnooze.hiddenUntil = day + 14`.
    - `unsnoozeSuggestion(userId, libraryItemId)` deletes the row.
    - Both are scoped by `userId` and throw `NotFoundError` on a count of 0.
    - Integration tests:
      - a foreign or missing item throws `NotFoundError`;
      - hidden on day 13, back on day 14 per the spec ACs;
      - after a snooze, the item rejoins in its usual turn place;
      - snoozing writes nothing to `LibraryItem`, so `updatedAt` and the library order are unchanged;
      - unsnooze plus a resolve restores the original and drops the replacement.
    **[Agent: prisma-database]**
  - [x] Add `api/hide-suggestion-fn.ts` and `api/unhide-suggestion-fn.ts`, each with a `.worker.ts` (POST, validated twice, `requireUserId()`, `parseDeviceDay` for `today`). Add `model/use-hide-suggestion.ts` in `features/home-suggestions`:
    1. Remove the card optimistically with `setQueryData`.
    2. Call `hideSuggestionFn`.
    3. On success, call `showUndoToast({ message: "Hidden for 2 weeks", onUndo })`, where `onUndo` calls unhide and then invalidates.
    4. On failure, restore the card and show `toast.error`.
    5. Always invalidate afterwards.

    Tests: an integration test for the workers; unit tests that the toast shows only after the server acknowledges, and that a failure restores the card. **[Agent: tanstack-fullstack]**
  - [x] Add a **Not now** button (`ghost`, `sm`) to `suggestion-card`, wired to `useHideSuggestion`. Component tests: the card leaves and "Hidden for 2 weeks" appears; hiding the last lead hides the section while the toast stays visible; Undo brings the card back. **[Agent: react-frontend]**
  - [x] Verify the slice end-to-end:
    1. Run the full gate.
    2. Start the dev server and record its PID.
    3. Seed two taste-qualifying games.
    4. Drive Home with the Playwright MCP:
       - Not now hides the card, the next game replaces it, and "Hidden for 2 weeks" with Undo appears.
       - Undo restores the original.
       - Hiding the only lead suggestion hides the section while the toast stays visible.
       - The library shows the game's status, Up Next position and ownership unchanged.
    5. Clean up: delete screenshots and seed scripts, stop the server and browser by PID, and remove the seeded rows.
    **[Agent: testing]**

- [x] **Slice 8: Docs and owner design review**
  - [x] Update the docs (tech §2.8):
    - `context/product/architecture.md` §3: catalogue categories (genres + themes, marker, writers) and suggestion state (three tables, device-day resolution, advisory lock).
    - `savepoint-tanstack/CONTEXT.md`: the terms "suggestion kind" and "device day".
    - Check that the two new slices' `CLAUDE.md` files are accurate.
    **[Agent: tanstack-fullstack]**
  - [x] Owner review capture via `scripts/design-review`:
    - Phone at 390×844, then 360 and 430 wide, then desktop at 1440×900, each in Light and Dark.
    - Seed data that produces three suggestions with a long followee name.
    - Report layout-check results (no overflow, the actions wrap cleanly on desktop, the section below the fold on phone) with the screenshot paths for the owner.
    - Once the owner has reviewed, delete the screenshots and stop the server and browser by PID.
    **[Agent: testing]**

- [x] **Slice 9: Feature Testing & Regression**

  > Verifies the whole feature end-to-end against functional-spec.md, run after all implementation slices are complete.
  - [x] Read functional-spec.md acceptance criteria in full. Generate acceptance-level tests that verify the entire feature as a whole — not individual slices. Cover applicable layers (unit for pure logic, integration for service interactions, e2e for user flows) based on the project's testing stack. Write tests with RED validation (must fail before implementation is confirmed done). Annotate each test with `@spec: 032-suggestions-from-owned-backlog` and `@regression` if suitable for long-term regression. **[Agent: testing]**
  - [x] Run all generated tests. All must pass. Fix any failures before proceeding. **[Agent: testing]**

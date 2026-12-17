# Tasks: Year in review (spec 033)

Specs: [functional-spec.md](./functional-spec.md) · [technical-considerations.md](./technical-considerations.md) · [design-handoff/README.md](./design-handoff/README.md). Paths are relative to `savepoint-tanstack/` unless they start with `infra/`, `scripts/` or `context/`. "tech §2.x" and "spec §2.x" point into the two specs.

**Every slice ships green.** The gate is `format:check`, `lint`, `typecheck`, `test:unit`, `test:integration` (every slice touches server or DB paths) and `build`. Slices that touch Lambdas also run `typecheck:lambdas`, `build:lambdas` and `smoke:lambdas`. Local services come from `docker compose up -d` (Postgres on :6432). The dev server runs on :6060 and signs in with the non-production credentials provider.

**UI tasks build from the design handoff.** Every `react-frontend` task reads `design-handoff/README.md` and the artboard named in tech §2.9's table before writing UI. The artboards are rebuilt with `CoverTint`, `GameCover`, theme tokens and `font-display`, never ported.

**Clock and dates.**
- Every entity and worker that depends on today takes an injectable `now` (default `new Date()`), so integration tests can pin Dec 1, Dec 31 23:30, Jan 1 and Jan 3 in any time zone.
- Browser checks run against the real clock. They assume the local date is in December 2026, so the 2026 recap is open.
- Closed-recap behaviour is verified by integration and component tests, not in the browser. If a browser check runs after Dec 31, 2026, it exercises the closed path instead and says so in its report.

**Verification data.** Live IGDB and Steam may be unreachable from the agent environment. Verify tasks seed games, library items, plays, notes, imported games and Steam history rows directly in the local database. Steam API calls are exercised only through the stubs in `test/integration/storefront-sync/stubs.ts`.

**Owner steps.** Agents never run `terraform apply`, `aws` mutations or `put-parameter`. Slices 8 and 10 end with a runbook step for the owner.

---

- [x] **Slice 1: The open 2026 recap shows the opening and the year in numbers**
  > Smallest user-visible value. Signed in during December, the person opens `/u/<handle>/year-in-review/2026` and sees the opening and the year in numbers from library and note data: games played, time played (hours · evenings), started, done ("N done", endings never counted), notes and busiest month. Anyone else at that address, or any unavailable year, gets "Page not found". No Steam, months, highlights or entry points yet.
  - [x] Add one additive migration with every schema change in tech §2.1, using `prisma:migrate`:
    - The `YearReview`, `SteamPlaytimeDelta`, `SteamLastPlayed`, `SteamAchievementUnlock` and `SteamAchievementProbe` tables, and the enums `YearReviewStatus` and `YearReviewCloseSource`.
    - The columns `ImportJob.playHistoryRecordedAt`, `ImportJob.achievementsReadable`, `user.timeZone`, and `user.generatedHandle` (unique, `dbgenerated("gen_random_uuid()::text")`).
    - Append the raw-SQL CHECKs from tech §2.1 to the migration file by hand.
    - Add a `FOOT-GUNS.md` entry for these CHECKs, next to #12.
    - Confirm `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma` is empty.
    - Regenerate the client.
    - Add factories to `test/factories/db.ts`: `createYearReview`, `createImportedGame`, `createImportJob` (sets `finishedAt` on terminal status), `createSteamPlaytimeDelta`, `createSteamLastPlayed`, `createSteamAchievementUnlock`. Extend the `FactoryDb` Pick.
    - Integration tests:
      - the CHECKs reject an OPEN row with content, a CLOSED row without content, and a `minutes <= 0` delta;
      - existing users receive distinct `generatedHandle` values;
      - deleting a user cascades to every new table.
    **[Agent: prisma-database]**
  - [x] Add the shared primitives (tech §2.3, §2.7):
    - `src/shared/lib/time-zone.ts`: a pure validate and parse of an IANA name, with UTC fallback.
    - `src/shared/api/get-request-time-zone.ts`: reads the `tz` cookie through `getRequest()`. Not `.server.ts`, the same pattern as `require-user-id.ts`.
    - A `TimeZoneCookie` effect mounted in `RootShell`.
    - `formatEveningsPlayed(minutes, eveningMinutes)` in `src/shared/lib/evenings.ts`, using `floor((2m+e)/(2e))` with "Less than an evening", "One evening" and "About N evenings". Consolidate the duplicated `DEFAULT_EVENING_MINUTES`.
    - A shared `formatCount(n, singular, plural?)`. Lift the inline plural from `your-play-card.tsx`.
    - Unit tests:
      - tz validation: valid, invalid, empty;
      - `formatEveningsPlayed`: 0, 52 and 53 min at 105; 210 min at 105 → "About 2 evenings"; 540 min at 180 → "About 3 evenings"; 30 min at 105 → "Less than an evening";
      - `formatCount`.
    **[Agent: tanstack-fullstack]**
  - [x] Create `src/entities/year-review/` model layer (tech §2.2, §2.3, §2.8):
    - `model/year-review-content.ts`: the full V1 Zod schema as a `discriminatedUnion("v")`, plus inferred types. Define every block now, even the ones later slices fill.
    - `model/availability.ts`: `resolveYearReviewAvailability`. Eligibility is "the account existed before the year ended".
    - `model/recap-handle.ts`: `recapHandle`.
    - `model/build-year-review.ts`: `buildYearReview(facts, { year, timeZone, eveningMinutes, asOf })`, filling `numbers` only, with figures above zero only and busiest-month ties going to the earlier month. Done counts once, uses the latest status, and never aggregates `doneOutcome`.
    - A static `MONTH_NAMES` and the number-label builders: "14 games played", "62 h · About 35 evenings", "9 started", "7 done", "23 notes", "Busiest month" / "March".
    - The slice's `CLAUDE.md`.
    - Unit tests, table-driven per spec §2.5 acceptance criteria:
      - the time-played readings for "3.5 h · About 2 evenings", "9 h · About 3 evenings" and "0.5 h · Less than an evening";
      - "4 done" with mixed endings, and no finished or let-go count anywhere in the content;
      - Done → Playing → not done; Let go → Playing → Finished counts once;
      - no done figure when there is no Done; the busiest-month tie; no "games added".
    - Availability tests:
      - before Dec 1; 2025; a future year; Nov 30 2027 for 2027;
      - a Dec 15 signup (available); a Jan 1 signup (no recap for the year before);
      - Jan 1 in UTC−12 and UTC+14.
    **[Agent: tanstack-fullstack]**
  - [x] Create the entity reads (tech §2.3, §2.8):
    - `api/load-year-facts.server.ts`, library and notes predicates only:
      - plays overlapping the year;
      - started;
      - done in the year (latest `statusChangedAt`);
      - notes and sessions with local month and day.
      - Postgres does the year bounds and month bucketing (`make_timestamptz` and the double `AT TIME ZONE`). The tz is validated first and passed as a bind parameter.
    - `api/get-year-review.server.ts`, the owner gate: load the **viewer**, then match the handle against their own `usernameNormalized` or `generatedHandle`.
      - Anything else, or UNAVAILABLE → `NotFoundError`.
      - The viewer's own generated handle when they now have a username → `canonical`.
    - Integration tests:
      - a session at 23:30 local on Dec 31, 2026 in `Pacific/Kiritimati` and `America/Los_Angeles` counts in 2026;
      - a DST month boundary;
      - a carried-over play overlaps the year;
      - the owner gate: another user's username, another user's generated handle and a made-up value → NotFound; own username and own generated handle → ready; generated handle plus username → canonical.
    **[Agent: prisma-database]**
  - [x] Add the page fn and route (tech §2.7, §2.8):
    - `src/features/view-year-review/api/get-year-review-page-data.ts` plus `.worker.ts`, using the worker split:
      - GET; `requireUserId()`; `getRequestTimeZone()`;
      - returns `needs-time-zone` when the cookie is absent;
      - persists `user.timeZone` when it changes;
      - for OPEN, live-computes and writes nothing.
    - Route `src/routes/_authed/u.$username.year-in-review.$year.tsx`:
      - NOT_FOUND → `notFound()`;
      - `canonical` → `redirect`;
      - `needs-time-zone` → a skeleton, then the client writes the cookie and calls `router.invalidate()` once;
      - on mount, a tz mismatch triggers a reconcile;
      - renders `YearReviewPage` from `@/widgets/year-review-page` with the parsed content and `isOpen`.
    - Confirm in `-route-tree.test.tsx` that `/u/$username/` and the new route coexist.
    - The slice's `CLAUDE.md`.
    - Tests:
      - a worker integration test for each output kind;
      - a route test that a NotFound renders the root `NotFoundPage`.
    **[Agent: tanstack-fullstack]**
  - [x] Build `src/widgets/year-review-page/` (tech §2.9; artboards `Main.dc.html` and `Desktop.dc.html`; empty states from `States.dc.html`):
    - `YearReviewPage` with the spec §2.4 section order; one `<h1>`; each section a `<section aria-labelledby>`.
    - `RecapOpening` with a plain surface until slice 2 supplies the tint.
    - `NumbersGrid` as a `<dl>`: 2 columns on phone, auto-fit on desktop, "Busiest month" as label over value.
    - `EmptyYear` reusing `EmptyState`, with both messages.
    - `CountedNote` with the "Games played" and "Time played" lines plus the 2026-only November line.
    - Rules: no `animate-in`; body text `text-base md:text-sm`.
    - Wiring into the route moved to the page fn and route task (the widget was built before the route existed).
    - Component tests (user-observable):
      - sections render in order;
      - figures appear only above zero;
      - no finished or let-go number appears;
      - the empty open year shows only the opening and "Nothing here yet for 2026. Your year in review fills in as you play.";
      - the November line appears in 2026 and not in 2027.
    **[Agent: react-frontend]**
  - [x] Verify the slice end-to-end:
    1. Run the full gate.
    2. Start the dev server in the background and record its PID.
    3. Seed user A (with a username) and user B. For A in 2026, seed:
       - 3 sessions (1 h, 2 h, 30 min);
       - one play started in March;
       - 2 games Done (one Finished, one Let go);
       - a note without time.
    4. Drive the browser with the Playwright MCP at 390×844 and at 1440×900:
       - A at `/u/<A>/year-in-review/2026` sees "2026", "Your year in review", "3.5 h · About 2 evenings", "2 done", and no finished or let-go count.
       - `/2025` and `/2027` show "Page not found".
       - B at A's address sees "Page not found".
       - A user without a username opens their recap at `/u/<generatedHandle>/year-in-review/2026`. After setting a username, the old address redirects.
    5. Clean up: delete every screenshot and seed script, stop the dev server and browser by their PIDs, and remove the seeded rows.
    **[Agent: testing]**

- [x] **Slice 2: The year month by month and the highlights**
  > Months with activity, each game on its cover tint with its line of parts, notes with **Read more** / **Show less**, and the carried-over January rows. The highlights are first game, last game ("Most recently"), Most evenings and up to 3 "what stayed with you" notes. The opening takes the Most-evenings tint.
  - [x] Extend `load-year-facts.server.ts` with `Game` metadata: title, slug, cover image id, `coverHue`, `coverChroma`, in one `id IN (...)` query. Integration test: the metadata is returned for every game key in the facts. **[Agent: prisma-database]**
  - [x] Extend `buildYearReview` (tech §2.2, §2.3):
    - `games` map.
    - `months[]` with ordered `parts`:
      - started;
      - sessions (count + minutes);
      - done(ending) in the Done month only;
      - carriedFrom(year) in January only.
    - Notes newest first, with full text and `localDay`.
    - `highlights`:
      - first: earliest activity event, carry-over excluded;
      - last;
      - `rankMostEvenings`, exported, with ties going to the earlier first activity;
      - stayed: newest 3 `STAYED` notes.
    - The opening tint taken from Most evenings.
    - Unit tests for the spec §2.6 and §2.7 acceptance criteria:
      - March "Started" then April "Done — Finished";
      - January "Still playing from 2025" plus February "1 session · 1 h";
      - no July block;
      - two May notes newest first;
      - first highlight is Game A, including when there is a carry-over;
      - the Most-evenings tie goes to Game A;
      - 5 stayed notes → the 3 newest.
    **[Agent: tanstack-fullstack]**
  - [x] Build the month and highlight components (artboards `Main.dc.html` and `Desktop.dc.html`):
    - `MonthSection` with an `<h3>`.
    - `MonthGameRow`:
      - `CoverTint variant="panel"`;
      - `GameCover size="xs"` with alt "Cover for {title}";
      - the title links to `/games/$slug`;
      - parts joined like `ContextLine`.
    - `ClampedNote`: `line-clamp-3`, `whitespace-pre-wrap`, measured clamp, `<button aria-expanded>` **Read more** / **Show less**, no animation, date via `formatCalendarDay(localDay)`.
    - `HighlightCard` and `StayedWithYouList`.
    - `RecapOpening` on the Most-evenings tint.
    - Desktop layout: months as a label column plus two-column rows; highlights in 3 columns.
    - Component tests:
      - empty months are absent;
      - the part order;
      - the title link;
      - Read more expands in place and flips `aria-expanded`, with stubbed jsdom layout;
      - a short note has no button;
      - "Most recently: X" for an open recap.
    **[Agent: react-frontend]**
  - [x] Verify the slice end-to-end:
    1. Run the full gate.
    2. Start the dev server in the background and record its PID.
    3. Seed the slice 1 data, plus:
       - a play from November 2025 still open;
       - a note longer than 3 lines;
       - 4 `STAYED` notes;
       - games with distinct cover hues.
    4. Drive the browser with the Playwright MCP at 390×844 and at 1440×900, against `design-handoff/canvas/Main.dc.html` and `Desktop.dc.html` for layout:
       - January shows "Still playing from 2025";
       - Read more expands and Show less collapses;
       - the tapped title opens the game page;
       - 3 stayed notes are shown;
       - the opening carries the Most-evenings tint;
       - no horizontal scroll at 360 wide.
    5. Clean up: delete every screenshot and seed script, stop the dev server and browser by their PIDs, and remove the seeded rows.
    **[Agent: testing]**

- [x] **Slice 3: "Continue [title] in 2027?" closes the open recap**
  > The closing section names the game the Home question would ask about (or the first Up Next game), on its tint, and links to its game page. The remaining Playing games and Up Next follow as small covers.
  - [x] Lift the Home ordering (`getLibrary` + `getLatestSessionDates` + `orderContinueGames`, `features/dashboard/api/get-dashboard-page-data.worker.ts:40-63`) to an entity or shared model, so Home and the recap share one implementation.
    - Home keeps its behaviour, with its existing tests still green.
    - Add the Playing + Up Next fact to `load-year-facts`.
    **[Agent: tanstack-fullstack]**
  - [x] Extend `buildYearReview` with `carried: { lead, playing[], upNext[] }`. The lead is not repeated, and the section is omitted when there is no material.
    - Unit tests for spec §2.8:
      - Game P with Q and R;
      - nothing Playing → Q leads and R follows;
      - both empty → omitted.
    **[Agent: tanstack-fullstack]**
  - [x] Build `ContinueIntoNextYear` (artboards `Main.dc.html` and `Desktop.dc.html`):
    - Open mode: the question panel on the lead's tint, linking to its game page.
    - Small cover links with "Playing" / "Up Next" captions, each with a hit box of at least 44 px.
    - A wide band on desktop.
    - Closed mode ("Carried into [year]", no question) is built now and fed by slice 7.
    - Component tests for both modes and the omitted case.
    **[Agent: react-frontend]**
  - [x] Verify the slice end-to-end:
    1. Run the full gate.
    2. Start the dev server in the background and record its PID.
    3. Seed one Playing game P and Up Next Q, R.
    4. Drive the browser with the Playwright MCP at 390×844:
       - the page reads "Continue P in 2027?" and shows Q and R below;
       - tapping P opens its page;
       - after removing P from Playing, it reads "Continue Q in 2027?" with only R below;
       - Home's question names the same game the recap leads with.
    5. Clean up: delete every screenshot and seed script, stop the dev server and browser by their PIDs, and remove the seeded rows.
    **[Agent: testing]**

- [x] **Slice 4: Finding it — the Home card and link, the Profile link, and the year switcher**
  > From Dec 1, Home shows the "Your 2026 in review" card with **Open** on the Most-evenings tint until the first open, then a one-line link. The owner's Profile shows a **Year in review** row once a recap is listed. The page's year switcher appears when more than one year is listed. Nobody else sees any of it.
  - [x] Add the entry data (tech §2.8):
    - `markYearReviewOpenedFn`: POST, upserts the row, sets `firstOpenedAt` only if it is null. Called from a client mount effect on the recap page, never the loader.
    - Dashboard worker `yearReview` slice `{ year, handle, opened, tint } | null`. The tint comes from `rankMostEvenings` over live facts, only while unopened; the slice reads the tz cookie. It is non-null only when availability is OPEN.
    - Profile worker `yearReviewYears` and `yearReviewHandle`, owner-only, `null` for any other viewer. The listing rule: closed eligible years since 2026 (no row needed), plus the current year once opened.
    - `listedYears` on the page fn.
    - Every one of these queries `select`s around `content`.
    - Integration tests:
      - a preload-style loader call does not set `firstOpenedAt`;
      - another viewer's profile payload carries no year-review fields;
      - "Jan 2, 2027, never opened" still lists 2026 (pinned `now`);
      - Profile and Activity reads never load `content`.
    **[Agent: tanstack-fullstack]**
  - [x] Build the entry UI (artboard `Entry.dc.html`):
    - `src/features/view-year-review/ui/year-review-home-entry`:
      - the card: "Your 2026 in review", plum **Open**, Most-evenings tint or the plain card;
      - the one-line tinted link;
      - both with `preload={false}`;
      - mounted in `dashboard-page.tsx` between the `PageHeader` block and `<ContinuePanel>`.
    - Profile: an owner-only "Year in review" row with the "Only you" pill, on its own row under the owner actions in `profile-overview.tsx`, via a new `latestYearReviewYear` / handle prop. It links to the newest listed year.
    - `YearSwitcher`: `<nav aria-label="Years">` with pill `<Link>`s and `aria-current`, hidden with fewer than 2 years.
    - Component tests:
      - card vs link vs absent;
      - the Profile row only for the owner with a listed year;
      - the switcher hidden for one year, with `aria-current` on the shown year.
    **[Agent: react-frontend]**
  - [x] Verify the slice end-to-end:
    1. Run the full gate.
    2. Start the dev server in the background and record its PID.
    3. Seed user A with activity and user B.
    4. Drive the browser with the Playwright MCP at 390×844:
       - A's Home shows the card above the "Continue …?" question;
       - A's Profile has no Year in review row;
       - tapping **Open** opens the recap;
       - back on Home, the card is now the one-line link;
       - A's Profile now shows the row, which opens 2026;
       - B viewing A's Profile sees no row and no card;
       - hovering the Home card (preload) before opening does not hide the card.
    5. Clean up: delete every screenshot and seed script, stop the dev server and browser by their PIDs, and remove the seeded rows.
    **[Agent: testing]**

- [x] **Slice 5: Signing in returns to the recap address**
  > A signed-out visitor at a recap address is sent to sign in and then returned to that address. Signing in as the owner opens the recap; signing in as someone else shows "Page not found". The return-to works for every guarded page.
  - [x] Add the return-to (tech §2.8):
    - `src/shared/lib/safe-redirect.ts` with `toSafeRedirect`.
    - `_authed.tsx` redirects to `/login?redirect=<location.href>`.
    - `login.tsx` gets `validateSearch` and sanitises on read. Its signed-in branch redirects to the safe target, else `/dashboard`.
    - `email-sign-in-form.tsx` and `cognito-sign-in-button.tsx` take an optional `callbackURL`, defaulting to `"/profile"`.
    - Tests:
      - `toSafeRedirect` unit tests (`//evil.com`, `/\evil`, `https://x`, `javascript:`, encoded slashes, `/login`, a valid path);
      - an `_authed` redirect test;
      - a login signed-in-branch test.
    **[Agent: tanstack-fullstack]**
  - [x] Verify the slice end-to-end:
    1. Run the full gate.
    2. Start the dev server in the background and record its PID.
    3. With the Playwright MCP, signed out:
       - open A's recap address → the login page;
       - sign in as A → A's recap opens;
       - sign out, open the same address, sign in as B → "Page not found";
       - open `/login?redirect=//evil.com` while signed in → `/dashboard`.
    4. Clean up: delete every screenshot and seed script, stop the dev server and browser by their PIDs, and remove the seeded rows.
    **[Agent: testing]**

- [x] **Slice 6: Pick your game of the year**
  > Highlights opens with "Pick your game of the year". **Pick** opens a sheet on phone (a dialog on desktop) listing the month-by-month games in first-activity order. Choosing saves; the card then shows the game on its tint with **Change** and **Remove**.
  - [x] Add `src/features/set-game-of-the-year/api/`:
    - `setGameOfTheYearFn` and `clearGameOfTheYearFn`, plus workers.
    - The entity validates the key against live `gotyCandidates` (OPEN) or `content.gotyCandidates` (CLOSED) and writes only `gotyKey`.
    - Add `gotyCandidates` to `buildYearReview`.
    - Tests:
      - unit: candidates in first-activity order, only month-by-month games;
      - integration: set, change, clear; a non-candidate key → ValidationError; another user cannot set.
    **[Agent: tanstack-fullstack]**
  - [x] Build `features/set-game-of-the-year/ui/` (artboard `States.dc.html`):
    - `GameOfTheYearCard` with the Pick / picked states.
    - The picker in `ResponsiveModal`: button rows with cover and title, "on Steam" tag for off-library games, `aria-pressed` on the current pick, tap saves.
    - Pass it into the widget as a slot prop, so Highlights leads with it.
    - Full-width on desktop.
    - Component tests:
      - Pick → choose → "Your game of the year: Game A" with Change and Remove;
      - Change → Game B;
      - Remove → back to Pick;
      - the list holds only candidates;
      - Sheet vs Dialog via mocked `useIsDesktop`;
      - no card without candidates.
    **[Agent: react-frontend]**
  - [x] Verify the slice end-to-end:
    1. Run the full gate.
    2. Start the dev server in the background and record its PID.
    3. Drive the browser with the Playwright MCP at 390×844 (sheet) and at 1440×900 (dialog), using the slice 2 seed:
       - pick Game A;
       - reload and confirm it persists on A's tint;
       - change to Game B;
       - remove it;
       - a year with no month-by-month games shows no card.
    4. Clean up: delete every screenshot and seed script, stop the dev server and browser by their PIDs, and remove the seeded rows.
    **[Agent: testing]**

- [x] **Slice 7: A past year's recap is frozen (close-on-read)**
  > Opening a past year closes it once. The snapshot is written and served unchanged from then on. A closed recap reads "And ended with…" and "Carried into [year]", keeps Steam figures after a disconnect, and still allows the game of the year pick.
  - [x] Add `src/entities/year-review/api/close-year-review.server.ts` (tech §2.6):
    - Refuse before `Ye(tz)`.
    - Read facts in a RepeatableRead transaction bounded by `asOf = Ye`.
    - Build and Zod-parse the content.
    - Compare-and-set: `createMany({ skipDuplicates })`, then `updateMany` `WHERE status='OPEN'`; the loser re-reads the winner.
    - Drop a dangling `gotyKey`.
    - ~~The tz is `user.timeZone`, else the cookie, else UTC.~~ The tz is the request's device zone (cookie), else `user.timeZone`, else UTC (`resolveRecapTimeZone`).
    - Imports only Prisma and `@env`: no `@tanstack/*`, `getRequest` or auth, so the Lambda in slice 8 can bundle it.
    - Integration tests with a pinned `now`:
      - two concurrent closes give one winner and identical content;
      - after close, moving a game back to Playing, editing a note and removing a library item leave the content unchanged (spec §2.10);
      - close refuses before year end.
    **[Agent: prisma-database]**
  - [x] Wire close-on-read into `getYearReviewPageDataFn`:
    - A past year with no CLOSED row closes with source `READ`, then serves the parsed content.
    - `isOpen=false` content drives "And ended with [title]" and the closed carry list.
    - The game of the year stays editable after close (the spec §2.12 assumption).
    - Tests:
      - a worker integration test with a pinned Jan 10, 2027: closes, then serves the same content on a second call; a pick after close persists;
      - an unknown content `v` → AppError, rendered by the route's `errorComponent`.
    **[Agent: tanstack-fullstack]**
  - [x] Closed rendering (artboard `States.dc.html`): delivered and tested by the widget tasks 1.6 (EmptyYear closed), 2.3 (And ended with) and 3.3 (Carried into).
    - "And ended with [title]".
    - `ContinueIntoNextYear` closed mode, "Carried into 2027", with no question.
    - `EmptyYear` closed: "Nothing was recorded for [year]." with no numbers, months, highlights or counted note.
    - Component tests for each.
    **[Agent: react-frontend]**
  - [x] Verify the slice: run the full gate plus the slice's integration tests with a pinned `now`. Report the frozen-content assertions. No browser run (see "Clock and dates"). Delete any temporary scripts. **[Agent: testing]**

- [x] **Slice 8: The scheduled year-end sweep closes every recap**
  > On Jan 1–3 at 14:00 UTC, EventBridge Scheduler sends a sweep message. A new Lambda pages every eligible user and closes each recap, including people who never opened theirs. Close-on-read remains the fallback.
  - [x] Add the sweep query to the entity:
    - `api/list-users-to-close.server.ts`: keyset over `user.id` (limit 200) for users created before Jan 1 of year+1 at 14:00 UTC, with no CLOSED row for the year, refined per user by `resolveYearReviewAvailability`.
    - Integration tests:
      - includes users with no row, Dec 15 signups, and OPEN rows;
      - skips users created after year end and already CLOSED rows;
      - the cursor pages correctly.
    **[Agent: prisma-database]**
  - [x] Add `src/lambdas/year-review-close/handler.ts` and `features/year-review-close/api/*.worker.ts` (tech §2.6):
    - Messages, Zod `v:1`:
      - `sweep { year?, cursor? }`: the year defaults to the current UTC year − 1; enqueue `close` per user with `SendMessageBatch` in groups of 10, then the next `sweep` with the cursor;
      - `close { userId, year }` → `closeYearReview(…, "SCHEDULED")`.
    - `batchItemFailures` for retryable errors; poison messages are acked.
    - `env.core.ts` gains the close queue URL.
    - Add the function to `scripts/build-lambdas.mjs` `functionNames` and `tsconfig.lambdas.json`.
    - `build:lambdas` and `smoke:lambdas` pass.
    - Handler unit tests: sweep fan-out and next cursor; close calls the entity; an already-closed recap is a no-op; error → item failure.
    **[Agent: aws-lambda-backend]**
  - [x] Terraform in `infra/stacks/storefront-sync/`:
    - `year-review-close-q` and its DLQ (same settings as `gather-q`).
    - The `year-review-close` Lambda from the stub zip with `ignore_source_code_hash`, its 7-day log group, and an event source mapping (batch size 1, `maximum_concurrency` 2, `ReportBatchItemFailures`).
    - Its execution role with `sqs:SendMessage` on its own queue (for the fan-out and the next cursor).
    - The SSM wiring the existing Lambdas use.
    - Add the function to the `deploy-lambdas` job in `.github/workflows/deploy.yml`.
    - Run `fmt`, `init -backend=false` and `validate`; no apply.
    **[Agent: aws-infra]**
  - [x] Terraform for the EventBridge Scheduler in the same stack. The design is pre-approved by tech §2.6, so implement it and don't redesign the stack layout. Put any layout or alternative suggestions under "Needs a decision" only.
    - `aws_scheduler_schedule` with `cron(0 14 1-3 1 ? *)`, timezone UTC, `flexible_time_window { mode = "OFF" }`, a retry policy and a DLQ.
    - Target: the `year-review-close-q` ARN with static input `{"v":1,"kind":"sweep"}`.
    - A dedicated execution role trusted by `scheduler.amazonaws.com` with an `aws:SourceAccount` condition, allowed only `sqs:SendMessage` on that queue.
    - Look up the arguments for the pinned AWS provider version.
    - Run `fmt`, `validate`, `trivy` and `checkov` (report any that aren't installed); write the plan outside the repo only if backend credentials exist.
    - Add the owner steps to `infra/docs/storefront-sync-runbook.md`: apply, then send one manual `sweep` message to test it.
    **[Agent: terraform-aws]**
  - [x] Verify the slice:
    1. Run the full gate plus `typecheck:lambdas`, `build:lambdas`, `smoke:lambdas` and `terraform validate`.
    2. Run the handler locally against the dev DB with the `inline` queue transport and a pinned clock of Jan 1, 2027 14:00 UTC. Confirm every seeded eligible user gets a CLOSED 2026 row, and that a second sweep changes nothing.
    3. Report the owner's apply steps.
    4. Delete temporary scripts and seeded rows.
    **[Agent: testing]**

- [x] **Slice 9: Steam play history — "Played on Steam", Steam hours, and off-library games**
  > Every sync now records Steam deltas and last-played dates. The recap shows "Played on Steam" and "X h on Steam" per month, counts Steam time in time played, and lists Steam games outside the library as "on Steam" with no link. Disconnecting Steam hides Steam figures in the open recap only.
  - [x] Add `src/entities/imported-game/api/record-steam-sync.server.ts` (tech §2.4):
    - One `$transaction` (timeout 60 s) with the advisory lock.
    - Pre-select the baseline.
    - Run the pure `computeSteamHistory`: no prior recorded sync for the account → no delta; game in the baseline → `max(0, new−old)`; game not in the baseline → full time. Last-played dates are recorded at or after the 2025-12-31 UTC floor.
    - Insert with `unnest`.
    - Run an `upsertImportedGamesBatchInTx` variant.
    - Set `playHistoryRecordedAt`.
    - Replace the call at `features/storefront-sync/api/gather.worker.ts:56-60`.
    - Delete the legacy `importSteamLibraryFn`, its worker, barrel exports, test mocks and `test/integration/import-steam-library.integration.test.ts`. First confirm with `rg` that nothing in the UI uses them.
    - Tests:
      - `computeSteamHistory` rule-table unit tests, including a decrease and an account change;
      - integration: redelivery (run twice) doesn't double-count; a mid-transaction throw rolls back; first sync records no deltas; spec §2.9's Nov 1 / Dec 10 cases (12 h; 5 h for a new game).
    **[Agent: prisma-database]**
  - [x] Add the Steam facts and builder parts:
    - In `load-year-facts`:
      - deltas grouped by appid and local month;
      - last-played dates with `createdAt < Ye`;
      - the appid → `ImportedGame` → `LibraryItem` merge;
      - off-library rows keyed `steam:<appid>`;
      - Steam included only while `steamId64` is set (OPEN).
    - In `buildYearReview`:
      - "X h on Steam" and "Played on Steam" parts;
      - Steam time in time played, busiest month and Most evenings;
      - off-library games in games played and the month rows;
      - counted-note Steam lines.
    - Tests:
      - integration: Oct 12 → October "Played on Steam"; Nov 18 still shown after a Feb 2027 replay; an off-library Sep 5 row; disconnect hides Steam in the open recap; a closed recap keeps it;
      - unit: "Sync Steam before the year ends to include December." appears only when connected.
    **[Agent: tanstack-fullstack]**
  - [x] Render Steam parts and off-library rows:
    - `GameCover src={null}` with `name=""`, a null tint, the "on Steam" label and no link.
    - Steam lines in `CountedNote`.
    - Component tests: an off-library row has no link and has the label; there is no Steam text when not connected.
    **[Agent: react-frontend]**
  - [x] Verify the slice end-to-end:
    1. Run the full gate plus `typecheck:lambdas`, `build:lambdas` and `smoke:lambdas`.
    2. Run two stubbed syncs through the `inline` transport: Nov 1 at 100 h, Dec 10 at 112 h, plus a new game at 5 h and an off-library game last played Sep 5.
    3. Start the dev server in the background and record its PID.
    4. Open the recap with the Playwright MCP at 390×844:
       - December shows "12 h on Steam" and the new game's 5 h;
       - September shows the off-library game "on Steam" with no link;
       - time played includes the Steam hours;
       - after disconnecting Steam, the Steam figures disappear.
    5. Clean up: delete every screenshot and seed script, stop the dev server and browser by their PIDs, and remove the seeded rows.
    **[Agent: testing]**

- [x] **Slice 10: Steam achievements**
  > After a sync, a best-effort stage reads unlock dates for recently played games. The recap shows "N achievements" per month and "N achievements on Steam" in the numbers. When game details are private, the figure is left out and the note explains why.
  - [x] Add the achievements runtime (tech §2.5):
    - The leaf `src/shared/api/steam/achievements-fetch.ts` with a Zod response schema.
    - Move `createPacer` to `src/shared/lib/pacer.ts` (≈200 ms) and update IGDB imports.
    - The `messages.ts` achievement message `{ v:1, jobId, chunkIndex, appIds ≤40 }`.
    - Gather enqueues chunks after its history transaction commits: delta games plus, on the first sync, this year's last-played games, minus probe `hasStats=false` rows younger than 90 days, capped at 300 sorted by delta.
    - Worker and handler `src/lambdas/steam-achievements/`:
      - unlocks inserted `ON CONFLICT DO NOTHING` above the floor;
      - no stats → probe row;
      - 403 private → `ImportJob.achievementsReadable=false` and the rest is skipped;
      - 429/5xx → item failure;
      - never touches ImportJob totals;
      - `steamId64` never logged.
    - `build-lambdas.mjs`, `tsconfig.lambdas.json` and `env.core.ts` gain the queue URL.
    - Tests:
      - unit tests for the response schema and chunk selection;
      - worker integration tests with `GetPlayerAchievements` stubs: ok, no-stats, private, 429; idempotent re-run; ImportJob completion unaffected.
    **[Agent: aws-lambda-backend]**
  - [x] Add the achievement facts and builder parts:
    - Unlocks with `unlockedAt` in the year and `createdAt < Ye`.
    - "N achievements" per month.
    - The numbers figure "N achievements on Steam".
    - The private flag from the latest year job with `achievementsReadable=false` drops the figure and adds the counted-note line.
    - Integration tests:
      - June 10 → "5 achievements" in June;
      - private → no figure plus the note line;
      - a Dec 30, 2026 unlock recorded Jan 3, 2027 is excluded from the closed 2026 recap.
    **[Agent: prisma-database]**
  - [x] Terraform: `steam-achievements-q` and its DLQ, the `steam-achievements` Lambda (stub, 7-day log group, event source mapping with batch size 1, `maximum_concurrency` 1, `ReportBatchItemFailures`), and SSM wiring for the Steam key. Grant gather `sqs:SendMessage` on the new queue. Add the function to `deploy.yml`. Run `fmt` and `validate`. Update the runbook with the owner's apply steps. **[Agent: aws-infra]**
  - [x] Verify the slice end-to-end:
    1. Run the full gate plus `typecheck:lambdas`, `build:lambdas`, `smoke:lambdas` and `terraform validate`.
    2. Run a stubbed sync through the `inline` transport with 5 achievements unlocked June 10, 2026.
    3. Start the dev server in the background and record its PID.
    4. With the Playwright MCP at 390×844:
       - June shows "5 achievements" and the numbers show "5 achievements on Steam";
       - re-running with the private stub removes the figure and shows "Achievements aren't shown because your Steam game details are private."
    5. Clean up: delete every screenshot and seed script, stop the dev server and browser by their PIDs, and remove the seeded rows.
    **[Agent: testing]**

- [x] **Slice 11: Product and architecture documents**
  - [x] Update the docs (tech §2.10):
    - `context/product/product-definition.md`: amend the anti-metric line and the "year-in-review counters" non-goal with "except in the person's own, private year in review".
    - `context/product/roadmap.md`: tick the archived "Year-in-Review / Wrapped" entry with a note pointing to spec 033 (ticked, never deleted).
    - `context/product/architecture.md`:
      - ADR-010, the Scheduler sweep plus close-on-read, amending ADR-008 for this yearly job and recording why close-on-write was rejected;
      - §3: the new tables, `generatedHandle` and the `tz` cookie;
      - §4/§5: the two queues and Lambdas and the schedule;
      - §6: the new log groups.
    - `savepoint-tanstack/CONTEXT.md`: the terms "recap year", "closed recap" and "recap handle".
    - Check the new slices' `CLAUDE.md` files.
    **[Agent: tanstack-fullstack]**

- [ ] **Slice 12: Contrast and owner design review against the handoff**
  - [x] Extend `src/shared/ui/contrast.test.ts`:
    - `foreground`, `muted-foreground` and `--tint-ink` on `--tint-wash` and `--tint-deep`;
    - at the chroma cap, across a hue sweep, in Light and Dark.
    - Any pair below AA moves that text onto `--tint-wash` or `foreground`; the test stays green.
    **[Agent: react-frontend]**
  - [ ] Owner review capture via `scripts/design-review`:
    - Write `context/spec/033-year-in-review/review-fixtures.sql` with a note longer than 3 lines, a long title, a game without a cover, an off-library Steam row, a tinted Most-evenings game, Playing and Up Next, and a game of the year.
    - Add the screens `year-in-review`, `year-in-review-empty`, `year-in-review-picker` (opened via `open()`), `home-year-card` and `profile-year-link` to `scripts/design-review/screens.ts`.
    - Run with `--spec 033-year-in-review --reseed` at 360/390/430 and 1440, in Light and Dark.
    - Report the layout-check results (body ≥15 px on phone, taps ≥44 px, no overflow) and how each screen compares with its `design-handoff/canvas/*.dc.html` artboard, with screenshot paths for the owner.
    - Once the owner has reviewed, delete the screenshots and stop the server and browser by PID.
    **[Agent: testing]**

- [x] **Slice 13: Feature Testing & Regression**

  > Verifies the whole feature end-to-end against functional-spec.md, run after all implementation slices are complete.
  - [x] Read functional-spec.md acceptance criteria in full. Generate acceptance-level tests that verify the entire feature as a whole — not individual slices. Cover applicable layers (unit for pure logic, integration for service interactions, e2e for user flows) based on the project's testing stack. Write tests with RED validation (must fail before implementation is confirmed done). Annotate each test with `@spec: 033-year-in-review` and `@regression` if suitable for long-term regression. **[Agent: testing]**
  - [x] Run all generated tests. All must pass. Fix any failures before proceeding. **[Agent: testing]**

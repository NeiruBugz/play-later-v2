# Entity: year-review

The year in review (spec 033): one pure model that turns a person's year of
facts into one content shape, shared by the live (open) view and the frozen
(closed) snapshot.

## Structure

- `model/year-facts.type` - `YearFacts`, the builder's INPUT. Rows arrive with
  `localMonth` (1-12) and `localDay` (`YYYY-MM-DD`) already computed;
  `PlayFact.startedLocalDay` and `DoneFact.localDay` let the builder order
  events by day without time-zone math. `continue: { playing, upNext }`
  (`ContinueFact = { libraryItemId, gameId }`) is the CURRENT state at load
  time, not the year's history: Playing in Home's Continue order, Up Next in
  queue order.
- `model/year-review-content` - the V1 Zod schema (`discriminatedUnion("v")`)
  and inferred types. Every block is defined up front; later slices fill them.
  Numbers are raw counts and minutes, never formatted strings. A figure at zero
  is absent from `numbers`, never `0`.
- `model/build-year-review` - `buildYearReview(facts, options)`, pure. Copies
  `facts.games` into content `games` under `lib:<gameId>` (a null cover becomes
  an absent `coverImageId`; a full IGDB URL passes through unchanged).
- `YearFacts.steam = { connected, played, minutes, achievements, achievementsPrivate, offLibraryTitles }`.
  Library-merged rows key as `lib:<gameId>`, off-library rows as `steam:<appid>`
  (`kind: "steam"`, no slug, no cover, null tint). Steam events are activity
  events: they feed first/last, month rows, Most evenings, busiest month, time
  played and games played. Achievements are activity events (first/last, month
  rows) but not games played, time played or Most evenings minutes.
- `model/activity-events` - `collectActivityEvents(facts)`: started (play begun
  in the year), note (with a game), done (latest per library item), sorted by
  `localDay`, then started < note < done, then input order. Carry-over is NOT an
  event. Source of `first`/`last` and of month row order.
- `model/build-months` - `buildMonths(plays, events, year)`: parts in order
  carriedFrom(year-1, January only), started, sessions (notes with
  `playedMinutes > 0`), steamMinutes, steamPlayed, achievements, done(ending) in the Done month only. Notes newest first.
  Months with no activity are absent.
- `model/build-highlights` - first/last from the event order; `mostEvenings` via
  `rankMostEvenings`; `stayedNotes` = newest 3 `STAYED` notes with a game.
- `model/build-carried` - `buildCarried(facts.continue)`: keys `lib:<gameId>`,
  lists deduped by game. The lead is the first Playing game, else the first Up
  Next game, and appears in neither list; a game in both lists stays in Playing.
  Both empty gives `{ playing: [], upNext: [] }` with no `lead` or `leadFrom`
  (section omitted). The lead is the game Home's question would ask about.
  `leadFrom` (`"playing" | "upNext"`) says which list the lead came from, so a
  closed recap can caption it; it is optional in the schema so frozen V1
  snapshots without it still parse (`v` stays 1).
- `model/rank-most-evenings` - `rankMostEvenings(candidates)`, exported so Home
  can reuse it. Most minutes wins; ties go to the earlier `firstActivityDay`,
  then input order; zero minutes never ranks.
- `model/number-labels` - `MONTH_NAMES` and `buildNumberLabels`, the only place
  that turns `numbers` into display text.
- `model/availability` - `resolveYearReviewAvailability`, the single source for
  OPEN / CLOSED / UNAVAILABLE. Page, Home and Profile all call it.
- `model/recap-time-zone` - `resolveRecapTimeZone({ requestTimeZone?, storedTimeZone? })`
  and `resolveRecapNow({ ..., now })`, the single owner of "which zone, and so
  which recap year, is it for this person right now". One precedence for every
  caller: the request's device zone (cookie), else `user.timeZone`, else null
  (callers that must answer add `DEFAULT_TIME_ZONE`; Home and Profile return
  nothing instead of guessing UTC). Unusable names are skipped. Never pick a
  zone inline: two surfaces that disagree on the zone disagree on the year near
  Jan 1, and a close can then meet a `ConflictError`.
- `model/recap-handle` - `recapHandle`, the address segment for a person.
- `model/local-day` - `Intl` helpers that read a local calendar day in an IANA
  zone. No date library.
- `api/load-year-facts.server` - `loadYearFacts({ userId, year, timeZone }, db = prisma)`
  returns `YearFacts` (plays overlapping the year, Done items, notes and
  sessions) plus `games`: title, slug, cover image id and tint (null when hue or
  chroma is null) for every distinct game id in those facts, keyed by `gameId`.
  Four raw queries (plays, Done, notes, Continue) in `Promise.all`, then one `id = ANY(...)` games query (none
  when there are no ids); `db` may be a transaction client so the close can read
  a consistent snapshot. Steam: `loadSteam` reads `user.steamId64` (connected flag; disconnected means empty facts), `SteamLastPlayed` (`playedAt` in the year AND `createdAt < Ye`, distinct appid + day) and `SteamPlaytimeDelta` (`recordedAt` in the year, summed per appid + local day), merged through live `ImportedGame` (appid → library `gameId` when a `LibraryItem` exists, else `offLibraryTitles[appId]` = `ImportedGame.name`). `SteamAchievementUnlock` (`unlockedAt` in the year AND `createdAt < Ye`, summed per appid + local day). `achievementsPrivate` is true iff the user's latest STEAM `ImportJob` created in the local year has `achievementsReadable = false`; when true, `achievements` is `[]`.
- `api/get-year-review.server` - `getYearReview({ viewerId, handle, year, timeZone, now? })`,
  the owner gate. Returns `{ kind: "canonical", handle }` or
  `{ kind: "ready", state, viewer, row }`; `row` never carries `content`.
- `api/persist-user-time-zone.server` - `persistUserTimeZone(userId, timeZone)`,
  one guarded `updateMany` (`timeZone` null or different) so an unchanged zone
  writes nothing. Called by the page fn after the owner gate passes.
- `api/close-year-review.server` - `closeYearReview({ userId, year, requestTimeZone?, source: "READ" | "SCHEDULED", now? })`
  returns `{ content, gotyKey, closedAt }`. An existing CLOSED row is returned
  as-is. Otherwise it throws `ConflictError` before `Ye(tz)` and
  `NotFoundError` for an unknown user. The zone comes from `resolveRecapTimeZone` (the
  request zone, else `user.timeZone`), else UTC; the sweep has no request, so it
  uses `user.timeZone`. Facts are read in a RepeatableRead
  transaction with `asOf = Ye` (`Ye` from `make_timestamptz` in Postgres). The
  compare-and-set is `createMany({ skipDuplicates })`, then one raw
  `UPDATE ... WHERE status='OPEN' RETURNING` that also nulls a `gotyKey` not in
  `content.gotyCandidates` (a game in `games` without a month-by-month row,
  such as an Up Next-only game, is dropped too). The
  loser returns the winner's stored snapshot. Lambda-safe imports only.
- `api/set-game-of-the-year.server` - `setGameOfTheYear({ viewerId, handle, year, gameKey, timeZone, now? })`
  and `clearGameOfTheYear({ viewerId, handle, year, timeZone, now? })`, both
  returning `{ gotyKey: string | null }`. Same owner gate as `getYearReview` (a
  foreign handle or an unavailable year is `NotFoundError`; the viewer's own
  generated handle is retried under the username). `timeZone` null falls back to
  `user.timeZone`, then UTC (`resolveRecapTimeZone`). Set validates `gameKey` against
  `content.gotyCandidates`: live (`loadYearFacts` -> `buildYearReview`) while
  OPEN, the frozen content once CLOSED (a past year not yet closed is closed
  first via `closeYearReview`, source READ). A key outside them is
  `ValidationError`. It writes only `gotyKey` (`createMany skipDuplicates` +
  `updateMany`, so `firstOpenedAt`, status and content are untouched). Clear
  never creates a row. The pick stays editable after close (spec 2.12).
- `model/build-goty-candidates` - `buildGotyCandidates(months, events)`: every
  game key with a month-by-month row (library and `steam:`), ordered by first
  activity event, no duplicates; a carried-over game with no activity event
  follows, in month order.
- `api/read-closed-year-review.server` - `readClosedYearReview(userId, year)`
  returns `{ content, gotyKey, closedAt }` or null (missing or OPEN);
  `parseStoredYearReviewContent` throws `ValidationError` for an unknown `v`.
- `api/list-users-to-close.server` - `listUsersToClose({ year, cursor?, limit = 200, now? })`
  returns `{ userIds, nextCursor }`, one year-end sweep page. Keyset over
  `user.id` for users created before Jan 1 of year+1 at 14:00 UTC with no CLOSED
  row for the year, kept only when `resolveYearReviewAvailability` (stored
  `timeZone`, else UTC; there is no request in the sweep) is `CLOSED`, so close never meets a `ConflictError`.
  `nextCursor` is the last SCANNED id when the page was full, else null, so a
  thinned page still advances; an empty `userIds` with a cursor is normal.
  Lambda-safe imports only.
- `api/list-year-review-years.server` - `listYearReviewYears({ userId, accountCreatedAt, timeZone, now? })`,
  the one listing rule: CLOSED eligible years since 2026 (no row needed) plus
  the current OPEN year once its row has `firstOpenedAt`; newest first. Used by
  the Profile entry and the page fn (which also adds the year on screen).
- `api/get-year-review-home-entry.server` - `getYearReviewHomeEntry({ userId, timeZone, now? })`
  returns `YearReviewHomeEntry | null`, non-null only when OPEN. Loads facts for
  the tint (`buildYearReview` highlights → `games[key].tint`) only while
  unopened. A null zone falls back to `user.timeZone`, else null.
- `api/get-year-review-profile-entry.server` - `getYearReviewProfileEntry({ ownerId, timeZone, now? })`
  returns `YearReviewProfileEntry | null` (null when no year is listed). The
  caller gates on ownership.
- `api/mark-year-review-opened.server` - `markYearReviewOpened({ userId, year, timeZone, now? })`.
  OPEN: `createMany(skipDuplicates)` with `firstOpenedAt`, then `updateMany`
  where `firstOpenedAt` is null. CLOSED: no-op. UNAVAILABLE: `NotFoundError`.

## Owner gate

- The viewer is loaded by id; the handle is matched only against the viewer's
  own `usernameNormalized` (case-insensitive) or `generatedHandle`. Another
  person is never looked up by handle, so a foreign username, a foreign
  generated handle, a made-up value and an UNAVAILABLE year are all one
  `NotFoundError`.
- The viewer's own generated handle while they have a username answers
  `canonical` with the username.

## Invariants

- Endings are never aggregated. `doneOutcome` is private: no figure, total or
  label counts Finished or Let go. An ending appears only on the `done` part of
  its own month row; `numbers` and labels never carry one (the test checks
  those, not the whole content).
- Done counts once per library item, whatever number of rows the facts carry
  for it. The loader returns only items whose CURRENT status is Done with
  `statusChangedAt` in the year, so a game moved back to Playing is absent.
- Games added to the library are never counted.
- Busiest month ties go to the earlier month.
- Steam shows only while `steamId64` is set (open recap); a closed recap keeps
  the frozen content. A last-played date or an achievement unlock recorded after `Ye` is in no year.
- Nothing but the single close CAS statement writes `status`, `closedAt` and
  `content` (FOOT-GUNS #13).
- Playing and Up Next order comes from the shared `orderContinueGames`
  (`@/shared/lib/order-continue-games`), the same function Home uses; an
  integration test compares the loader with `getDashboardPageDataWorker`.
  Continue game ids are included in `games`.

## Facts and content contract

- The loader (`api/load-year-facts.server.ts`) returns exactly `YearFacts`.
- The opening tint is `games[highlights.mostEvenings.gameKey].tint`; there is
  no dedicated field.
- Time-zone math happens in Postgres (`AT TIME ZONE`). The builder only
  buckets by the `localMonth` it is given; the one exception is `isOpen`, read
  from `asOf` in the content's time zone.
- `asOf` is the compute instant; at close it is the local year end, so dated
  facts do not depend on when the close runs.
- `model/` is client-safe: no Prisma, no `.server.ts` imports.

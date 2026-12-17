# Entity: suggestion

The "Something else?" suggestions on Home (spec 032): up to three games from the
person's own owned Want backlog, resolved once per device day.

## Structure

- `model/suggestion.type` - `HomeSuggestion`, the only shape that leaves the
  slice. Plain string unions, no Prisma import. The followed reason carries a
  name and a status; rating, `doneReason` and `isOwned` have no field to ride in.
- `model/suggestion.constants` - `KIND_ORDER` (turn order of the kinds) and the
  thresholds. `index.ts` exports these client-safe parts only; queries are
  imported by path (`@/entities/suggestion/api/<file>.server`).
- `api/eligibility.sql.server` - `eligibleBacklogItem` (Want, owned, not in Up
  Next, not snoozed, released) and `releasedBefore`. Expects the aliases `li`
  and `g`.
- `api/turn-order.sql.server` - `joinPickOfKind` (alias `p`) and `turnOrder`.
  Every kind query ends in `turnOrder(today)` then `LIMIT 1`.
- `api/find-<kind>-candidate.server` - one best candidate per kind, shaped
  `FindSuggestionCandidate` (`suggestion-search.type`), registered in
  `CANDIDATE_FINDERS` in `resolve-home-suggestions.server`. A new kind adds a
  finder and one registry entry.
  - `find-taste-candidate`: a Want game from a genre or theme the person rates
    highly (at least `TASTE_MIN_RATED` ratings, average at least
    `TASTE_MIN_AVG_RATING`, over games whose categories were fetched). The
    reason is the best qualifying category.
  - `find-followed-candidate`: a Want game that a public person the viewer
    follows is playing or has finished within `FOLLOWED_WINDOW_DAYS`. Only the
    person's name and status leave the query.
  - `find-short-candidate`: a Want game at most `SHORT_MAX_EVENINGS` of the
    person's own evenings long. `SHORT_FOR_THE_PERSON` is
    `2s < (2N + 1) * 60 * eveningMinutes` (the `formatEvenings` rounding), in
    bigint so a huge length cannot overflow int4. An unknown or zero length
    never qualifies.
- `api/resolve-home-suggestions.server` - `resolveHomeSuggestions(userId,
deviceDay)`: transaction, per-person advisory lock, day marker, per-kind loop.

## Rules

- Days are text. Pass `YYYY-MM-DD` and cast `::date` in SQL, read dates back as
  `::text`. A JS `Date` in the loop shifts a day with the server time zone.
- "Released" is stricter than `isUpcomingRelease`: no release date is not
  released. The parity test pins this and the other documented divergences.
- `turnOrder` coalesces `p."lastShownDay" = today` to false. Without it a
  never-shown game (NULL) sorts before today's pick and the pick flips.
- A pick row is written only for a game that was shown, and only moves forward
  (`lastShownDay` older than today). Re-writing today's row would change its
  `shownAt` and with it today's stable pick.
- The day never goes backwards: `today = max(deviceDay, SuggestionDay.day)`.
- The section shows only when a kind other than SHORT has a pick. Otherwise the
  day is recorded as hidden and no pick row is written.
- Ownership lives in the queries: every one starts from `LibraryItem WHERE
"userId" = ...`.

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
  `FindSuggestionCandidate` (`suggestion-search.type`). New kinds register in
  `CANDIDATE_FINDERS` in `resolve-home-suggestions.server`.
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

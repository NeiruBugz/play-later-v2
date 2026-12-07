# Entity: year-review

The year in review (spec 033): one pure model that turns a person's year of
facts into one content shape, shared by the live (open) view and the frozen
(closed) snapshot.

## Structure

- `model/year-facts.type` - `YearFacts`, the builder's INPUT. Rows arrive with
  `localMonth` (1-12) and `localDay` (`YYYY-MM-DD`) already computed.
- `model/year-review-content` - the V1 Zod schema (`discriminatedUnion("v")`)
  and inferred types. Every block is defined up front; later slices fill them.
  Numbers are raw counts and minutes, never formatted strings. A figure at zero
  is absent from `numbers`, never `0`.
- `model/build-year-review` - `buildYearReview(facts, options)`, pure.
- `model/number-labels` - `MONTH_NAMES` and `buildNumberLabels`, the only place
  that turns `numbers` into display text.
- `model/availability` - `resolveYearReviewAvailability`, the single source for
  OPEN / CLOSED / UNAVAILABLE. Page, Home and Profile all call it.
- `model/recap-handle` - `recapHandle`, the address segment for a person.
- `model/local-day` - `Intl` helpers that read a local calendar day in an IANA
  zone. No date library.
- `api/load-year-facts.server` - `loadYearFacts({ userId, year, timeZone }, db = prisma)`
  returns `YearFacts` (plays overlapping the year, Done items, notes and
  sessions) plus `games`: title, slug, cover image id and tint (null when hue or
  chroma is null) for every distinct game id in those facts, keyed by `gameId`.
  Three raw queries in `Promise.all`, then one `id = ANY(...)` games query (none
  when there are no ids); `db` may be a transaction client so the close can read
  a consistent snapshot. Steam facts are not here.
- `api/get-year-review.server` - `getYearReview({ viewerId, handle, year, timeZone, now? })`,
  the owner gate. Returns `{ kind: "canonical", handle }` or
  `{ kind: "ready", state, viewer, row }`; `row` never carries `content`.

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
  label counts Finished or Let go. Slice 2 puts an ending only on the
  `done` part of its own month row; `numbers` never carries one.
- Done counts once per library item, whatever number of rows the facts carry
  for it. The loader returns only items whose CURRENT status is Done with
  `statusChangedAt` in the year, so a game moved back to Playing is absent.
- Games added to the library are never counted.
- Busiest month ties go to the earlier month.

## Facts and content contract

- The loader (`api/load-year-facts.server.ts`) returns exactly `YearFacts`.
- Time-zone math happens in Postgres (`AT TIME ZONE`). The builder only
  buckets by the `localMonth` it is given; the one exception is `isOpen`, read
  from `asOf` in the content's time zone.
- `asOf` is the compute instant; at close it is the local year end, so dated
  facts do not depend on when the close runs.
- `model/` is client-safe: no Prisma, no `.server.ts` imports.

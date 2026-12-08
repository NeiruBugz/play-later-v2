# Feature: view-year-review

Reading the year in review (spec 033): the page server fn behind
`/u/$username/year-in-review/$year` and the browser side of the time-zone
handshake.

## Structure

- `api/get-year-review-page-data.worker` - `getYearReviewPageDataWorker(userId, data, { timeZone, now? })`.
  Plain async, owns the auth gate and Zod validation. Tests import this, never
  the wrapper (foot-gun #8). `timeZone` is the cookie value, `null` when absent;
  `now` is injectable so tests pin December.
- `api/get-year-review-page-data` - `getYearReviewPageDataFn`, GET. Resolves the
  user with `requireUserId()` and the zone with `getRequestTimeZone()`, then
  delegates to the worker.
- `api/mark-year-review-opened.worker` / `api/mark-year-review-opened` -
  `markYearReviewOpenedWorker(userId, { year }, { timeZone, now? })` and
  `markYearReviewOpenedFn` (POST, input `{ year }`). Called only from the recap
  route's client mount effect (state OPEN), never from a loader: a hover-preload
  runs the loader and must not count as an open.
- `ui/year-review-time-zone-sync` - renders nothing; the client half of the
  handshake below.
- `ui/year-review-home-entry` - props `{ entry: YearReviewHomeEntry }` (entity
  type). Unopened: a tinted card (decorative `font-display` year, h2 "Your {year}
  in review", plum **Open** link). Opened: a one-line tinted link. `tint: null`
  is the plain card surface. Both links are `preload={false}`: hover-preloading
  must never count as opening or close a year. `widgets/dashboard-page` imports it
  by its `ui/` path, not the feature root, because the root barrel also exports
  the page server fn and drags session/auth server code into client tests.

## Page data

`YearReviewPageData` is one of:

- `{ kind: "needs-time-zone" }` - no `tz` cookie. Never guesses UTC near a year
  boundary.
- `{ kind: "canonical", handle }` - the viewer's generated handle while they own
  a username. The route redirects to the username address.
- `{ kind: "ready", state, timeZone, content, gotyKey, listedYears, handle }`.
  `handle` is the viewer's own recap handle (`recapHandle`). `listedYears` comes
  from `listYearReviewYears` (newest first) plus the shown year, so the
  switcher always includes the year on screen even before it is marked opened.

`NotFoundError` covers a foreign or made-up handle, an unavailable year and a
year segment that is not exactly four digits. The route turns it into
`notFound()`, so the root `NotFoundPage` renders and the address looks made up.

## Writes

Loading the open year's recap writes only `user.timeZone`, through
`persistUserTimeZone` (`entities/year-review/api`), after the owner gate passes.
No `YearReview` row, no `firstOpenedAt`: those come from `markYearReviewOpenedFn`
(row created or `firstOpenedAt` set once, never moved; a closed year is a
no-op; an unavailable year is `NotFoundError`).

Opening a past year (state `CLOSED`) closes it once. `resolveContent` in the
worker is the one seam where content is produced: for `OPEN` it live-computes and
takes `gotyKey` from the row; for `CLOSED` it calls `closeYearReview({ source:
"READ", fallbackTimeZone: <cookie zone>, now })` and serves the returned content
and `gotyKey` (the stored snapshot, parsed; the first reader writes it, later
readers get the same content whatever the library does since). Nothing here
blocks the game of the year pick on a closed row. An unknown stored content
version surfaces as `ValidationError`; the route's `errorComponent` renders it
(`UNAUTHORIZED` offers sign-in, everything else a generic message).

## Time-zone handshake

1. First visit, no cookie: the fn answers `needs-time-zone`; the route shows a
   loading skeleton and `YearReviewTimeZoneSync serverTimeZone={null}` writes
   the device zone to the cookie and calls `router.invalidate()` once.
2. Reconcile: the fn answers `ready` with the `timeZone` it used. On mount, if it
   differs from the device zone, the same component rewrites the cookie and
   invalidates once.
3. A ref keeps the reload to once per mount. The component sits in the same
   position in the skeleton and recap branches, so the step-1 reload does not
   remount it and loop.

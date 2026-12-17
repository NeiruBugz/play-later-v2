# Feature: home-suggestions

The "Something else?" section on Home. The slice resolves today's suggestions
for the signed-in user and hands them to the Home widget, and lets the person
hide one for two weeks ("Not now") with an Undo.

## Structure

- `api/get-home-suggestions-fn` — `{ today: "YYYY-MM-DD" }` -> `{ suggestions }`
  (0-3 items). A `POST` because a first visit of the day writes the pick rows
  and the day marker. `*.worker.ts` re-parses the input, rejects a missing
  `userId` with `UnauthorizedError`, and delegates to `resolveHomeSuggestions`
  in `entities/suggestion`.
- `api/hide-suggestion-fn` — `{ libraryItemId, today }` -> `{ ok: true }`. Upserts
  the snooze to `today + 14` through `snoozeSuggestion`. A `POST`; `today` goes
  through `parseDeviceDay` in the validator and again in the worker.
- `api/unhide-suggestion-fn` — `{ libraryItemId }` -> `{ ok: true }`. Deletes the
  snooze. An owned item with no snooze (a second Undo) is a `NotFoundError`,
  like a missing or foreign item.
- `model/parse-device-day` — a real calendar day within one day of the server's
  UTC day (time zones span UTC-12 to UTC+14), otherwise `ValidationError`. It
  takes the clock as a second argument. Used in `.validator` and again in the
  worker.
- `model/home-suggestions-query` — key `["home-suggestions", today]`,
  `staleTime: 0`, `refetchOnMount: "always"`, `refetchOnWindowFocus: true`.
- `model/use-home-suggestions` — the one hook Home calls; returns
  `HomeSuggestion[]`, `[]` while pending, on any error, and when only a short
  suggestion is left (a `select` gate: a short one never shows alone).
- `model/use-hide-suggestion` — `{ hide(libraryItemId), isPending }`. Cancels
  in-flight suggestion queries, removes the card from every cached answer
  (optimistic), calls `hideSuggestionFn`, then shows the Undo toast "Hidden for
  2 weeks" only after the server acknowledges. On failure it puts the card back
  at its place (only if the cache no longer has it) and shows
  `toast.error(getUserFacingErrorMessage(e))`. It always invalidates the base
  key afterwards, to fetch the replacement.

## Invariants

- **Never fetch with the server's day.** `useDeviceToday()` reads the UTC day
  during SSR and hydration, so the query is `enabled` only after hydration.
- **Suggestions stay out of the dashboard loader.** The server has no device
  day, and the loader would pull `.server.ts` into the route (foot-gun #2).
- **Router invalidations refresh the key.** Start playing, Put in Up Next and
  their Undos end in `router.invalidate()`, which does not touch the
  QueryClient, so the hook listens to `router.subscribe("onResolved")` and
  invalidates `HOME_SUGGESTIONS_QUERY_KEY` with the default `cancelRefetch`. It
  skips events with `hrefChanged: true` (first load or a real navigation): those
  are covered by `refetchOnMount: "always"`, and invalidating would send a
  second request. `router.invalidate()` reloads the same location, so its event
  has `hrefChanged: false`. Do not pass `cancelRefetch: false`: an invalidation
  that joins an older in-flight refetch lets that stale answer clear the
  invalidated flag, and the replacement never loads. The subscription is removed
  on unmount.
- **Hide outlives the card.** The card unmounts on the optimistic removal, and
  the whole section can unmount when the last lead goes. Toast, Undo, refetch
  and error handling therefore run on the `QueryClient` from module functions,
  never on mutate-level callbacks of a mounted component. `hide` never rejects;
  Undo never rejects (an unhide failure shows `toast.error`, then refetches).
  `cancelQueries` runs before the optimistic write so a refetch already in
  flight cannot resurrect the hidden card. All cache work is keyed by the base
  key, so a device day that flips between hide and settle does not matter.
- **Errors are swallowed.** A failed request means no section, never an error
  state on Home.
- Integration tests import the worker, not the `createServerFn` wrapper
  (foot-gun #8); they live in `test/integration/home-suggestions/`.

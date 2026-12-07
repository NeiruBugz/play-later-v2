# Feature: set-game-of-the-year

Picking, changing and removing the game of the year in a year in review (spec
033, functional spec 2.12). The card and picker UI land in `ui/` in the next
task.

## Structure

- `api/set-game-of-the-year.worker` - `setGameOfTheYearWorker(userId, { handle, year, gameKey }, { timeZone, now? })`.
  Plain async, owns the auth gate and Zod validation; tests import it, never the
  wrapper (foot-gun #8). `timeZone` is the cookie value (`null` when absent).
- `api/set-game-of-the-year` - `setGameOfTheYearFn`, POST, input
  `{ handle, year: number, gameKey }`.
- `api/clear-game-of-the-year.worker` / `api/clear-game-of-the-year` -
  `clearGameOfTheYearWorker` and `clearGameOfTheYearFn`, POST, input
  `{ handle, year: number }`.
- Both fns return `{ gotyKey: string | null }`: the saved pick (`null` after a
  clear). `handle` is the `$username` segment of the recap address.

## Rules

- The entity (`entities/year-review/api/set-game-of-the-year.server`) does the
  work: owner gate, candidate check, one write of `gotyKey`. See the entity
  CLAUDE.md.
- A key outside the candidates (live while OPEN, frozen once CLOSED) is
  `ValidationError`; another person's handle and an unavailable year are
  `NotFoundError`.
- Allowed after the year closes: the one exception to the frozen recap. The
  content is never rewritten.
- UI calls these through `useMutationAction`, then `router.invalidate()` so the
  page data re-reads `gotyKey`.

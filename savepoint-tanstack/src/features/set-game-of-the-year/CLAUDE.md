# Feature: set-game-of-the-year

Picking, changing and removing the game of the year in a year in review (spec
033, functional spec 2.12).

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

- `ui/game-of-the-year-card` - `GameOfTheYearCard({ handle, content, gotyKey })`,
  `content` is `year` + `games` + `gotyCandidates`. Pick state: dashed card,
  "Pick your game of the year", **Pick**. Picked state: the game on its tint
  (null tint = plain surface), "Your game of the year: {title}", **Change** and
  **Remove**. Renders nothing when no candidate resolves in `games`.
- `ui/game-of-the-year-picker` - `ResponsiveModal` (Sheet on phone, Dialog on
  desktop), a `<ul>` of button rows (cover, title, "on Steam" pill for `steam`
  games). The current pick has `aria-pressed`; tapping a row saves and closes.
  Rows come from `gotyCandidates` order, never from all of `games`.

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
- The card holds no copy of the pick: `gotyKey` is page data, and
  `useMutationAction` invalidates the router after a save or remove. The picker
  closes only on success; a failure toasts and leaves it open.
- The widget cannot import this feature: the route builds the card and passes it
  to `YearReviewPage` as `gameOfTheYear`. The route passes it only when
  `gotyCandidates` is non-empty (the widget would otherwise show an empty
  Highlights section); the card also returns null as a guard.
- `font-display` is used on the card title and is on the brand allowlist in
  `test/brand/design-reset.acceptance.test.ts`.

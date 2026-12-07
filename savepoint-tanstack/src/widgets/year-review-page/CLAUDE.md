# year-review-page

Presentational page for the year in review (spec 033): takes the parsed `YearReviewContentV1` plus `isOpen`, never raw JSON, no Zod. Not wired to a route here; the route owns data and availability.

- `isOpen` is a prop, not `content.isOpen`: a frozen snapshot is closed whatever its content says.
- Section order follows spec section 2.4. Sections owned by later slices (year switcher, months, highlights, continue, game of the year) slot between `RecapOpening` and `CountedNote`; until then they render nothing.
- "Had activity" is read from the content (`numbers` has a figure or `months` is non-empty). Without activity the page is the opening plus `EmptyYear`: no numbers and no `CountedNote`.
- `NumbersGrid` renders the `{ value, label }` pairs from `buildNumberLabels`. Busiest month is label over value. The achievements figure has no label yet (spec slice 10).
- `RecapOpening` takes an optional `tint`; `null` renders the plain surface. Slice 2 supplies the Most-evenings tint.
- `EmptyYear` is the handoff's plain muted paragraph (not `EmptyState`) under a visually hidden `h2`, so the outline stays one h1 plus h2 sections.
- Body text is `text-base md:text-sm` (15 px phone floor). No `animate-in`, no inline colors.

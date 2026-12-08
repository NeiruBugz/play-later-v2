# Handoff: Year in review (spec 033)

>[toc]

Design reference for [`../functional-spec.md`](../functional-spec.md). Made 2026-12-07 on a claude.ai Design canvas.

- [Live canvas](https://claude.ai/artifact/UMDTidJbs3mb5VvjnuUkTw): _the editable, clickable source of truth; private to the owner_
- `canvas/`: _snapshot of the canvas sources at the time of the handoff (byte-identical to the live version `1796664957-bac2`)_


## About the design files

The `canvas/*.dc.html` files are Design Component sources. They need the canvas runtime (`support.js`), so they do **not** open standalone in a browser; use the live canvas to view or click through them. They are a **reference for look, layout and copy**, not code to port. Rebuild inside `savepoint-tanstack` with its own stack:

- `CoverTint` (`src/shared/ui/cover-tint/`) for every tinted surface; the mocks reproduce its exact oklch formula (`--tint-wash` 0.915 / 0.255, `--tint-deep` 0.87 / 0.31, `--tint-ink` 0.44 / 0.8, chroma capped at 0.04).
- Tokens from `src/styles.css` (`--background`, `--card`, `--primary` plum, `--muted-foreground`, `--border`) and `font-display` (Zilla Slab) for headings over Geist. No inline colors (widgets lint rule).
- Covers in the mocks are flat hue blocks; use `GameCover` with alt `"Cover for {title}"`.


## Artboards

### Main — phone, 2026 recap, open, Light
---
The full page in spec order (2.4): opening on the Most-evenings tint, the year in numbers, the year month by month, highlights led by the game of the year, "Continue Death Stranding 2 in 2027?", the note on what's counted. Interactive: **Read more** expands a note; a `dark` tweak switches the theme.

### Entry — Home card, Home link, Profile link
---
- Home from Dec 1 until first open: year in review card above the Home question, on the Most-evenings tint, plum **Open** button.
- Home after first open: one-line tinted link "Your 2026 in review".
- Own Profile: "Year in review" row in the profile list (owner only).

### States
---
- Open recap with no activity, nothing Playing, Up Next empty: opening + "Nothing here yet for 2026…".
- Closed recap with no activity: year switcher (2026 / 2027 pills, `aria-current` on the shown year), "Nothing was recorded for 2027.", "Carried into 2028".
- Game of the year: **Pick** card → bottom sheet listing candidates in first-activity order (Steam-only games tagged "on Steam") → picked card with **Change** / **Remove**. Interactive.
- Closed recap ending: "Carried into 2027" (no question) and the note on what's counted with the Steam-private achievements line.

### Desktop — 2026 recap, open, Dark
---
Fluid page (max-width 1080): numbers in an auto-fit grid, months as a label column + two-column rows, game of the year as a full-width card, the other highlights in three columns, Continue as a wide tinted band. Collapses to the phone layout.


## Assumptions and additions beyond the spec

- Sample data only: five months are shown, not a full year. Figures hold where they overlap (62 h ≈ 35 evenings at 1.75 h; Metal Gear Solid Delta 14 + 10 h ≈ 14 evenings).
- "Show less" after **Read more** expands (the spec only defines opening).
- An "Only you" pill on the Profile link (not in the spec).
- Busiest month is laid out as label over value ("Busiest month" / "March") rather than the one-line "Busiest month: March".
- Closing-section covers carry a small "Playing" / "Up Next" caption.


## Findings for the spec

1. **Steam hours in 2026 will be nearly empty.** The first sync after release counts nothing (2.9), so "X h on Steam" needs two December syncs. The 2026 recap will mostly show "Played on Steam" and achievements.
2. **The Home card's tint can drift through December.** It follows the Most-evenings game (2.2), which changes as the person plays. Consider fixing it at first view.
3. **2.12 open question still blocks one state:** whether the game of the year stays editable after Dec 31. Not drawn until decided.
4. **The empty open year is sparse.** Opening + one sentence can read as broken; a library link may help (not in the spec).

---
category: Games
---

A surface tinted by the colour of a game cover. This is the one place colour comes from content, and it is always quiet: chroma is capped at 0.04.

- `tint` is `{ hue, chroma }` (OKLCH hue in degrees), or `null` for a plain card surface.
- `variant="panel"` is a flat tinted block; add your own `rounded-2xl` and padding. `variant="header"` fades into the page background.
- Inside it, `var(--tint-ink)` is a tinted text colour and `var(--tint-deep)` a deeper fill for bars and dividers. Do not put small `text-muted-foreground` text on `--tint-deep`.

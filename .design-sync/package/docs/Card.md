---
category: Layout
---

The content surface: `bg-card`, `rounded-2xl`, a hairline ring and no shadow.

Parts: `CardHeader` (holds `CardTitle`, `CardDescription` and an optional `CardAction` pinned top right), `CardContent`, `CardFooter`. Parts carry the horizontal padding, so put content inside them, not directly in `Card`.

- `size="sm"` tightens the spacing from 24px to 16px. Read it as `--card-spacing` when aligning your own rows.
- `variant="outlined"` has a stronger ring; `default` and `flat` look the same.
- Add `border-t` to `CardFooter` (or `border-b` to `CardHeader`) for a divider; padding adjusts.

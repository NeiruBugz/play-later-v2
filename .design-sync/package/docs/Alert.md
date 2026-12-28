---
category: Feedback
---

A message that stays on the page. For something that passes, use a toast (`Toaster`).

Parts: `AlertTitle`, `AlertDescription`, `AlertAction` (pinned top right). Put an icon as the first child and the grid makes room for it.

- `variant`: `default`, `info`, `success`, `warning`, `error`. `destructive` looks the same as `error`.
- Only the text and icon take the colour. The surface stays `bg-card`; do not tint it.

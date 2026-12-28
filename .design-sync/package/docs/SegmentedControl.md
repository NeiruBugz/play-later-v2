---
category: Forms
---

Switches between two to four exclusive options in a row: a status, or grid and list. For panels of content, use `Tabs`.

- Controlled: `value`, `onValueChange`, and `options` as `{ value, label, icon, ariaLabel, disabled }[]`.
- `value=""` means nothing is selected.
- `scrollable` lets a long row scroll sideways on phone. Always pass `ariaLabel`.

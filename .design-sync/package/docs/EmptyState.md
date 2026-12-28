---
category: Feedback
---

What a list shows when it has nothing in it. Say what is missing and offer the next step; do not blame the user.

- `action` and `secondaryAction` are objects: `{ label, onClick, to, variant, size, disabled }`. With `to` the action is a link. Both are usually `variant: "outline"`.
- `spacing`: `spacious` for a whole page (default), `comfortable`, `compact` inside a section.
- Use `role="alert"` when the list failed to load.
- `icon` takes the component, not an element: `icon={Icons.Library}`. Leave it out with `compact`.

---
category: Actions
---

Starts an action. One `default` (plum) button per view or panel; everything beside it is `outline` or `ghost`. `destructive` is for removal, `link` for inline navigation.

- Sizes `default`, `sm`, `lg` and the `icon*` sizes are 44px tall on phone and shrink at `md`. Do not override the height.
- Mark icons with `data-icon="inline-start"` or `data-icon="inline-end"` so the padding adjusts. Icon-only buttons need `aria-label`.
- `loading` shows a spinner and disables the button.
- To style a link as a button, pass `render={<a href="..." />}`, or put `buttonVariants({ variant, size })` on the anchor.

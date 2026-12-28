---
category: Actions
---

Starts an action. One `default` (plum) button per view or panel; everything beside it is `outline` or `ghost`. `destructive` is for removal, `link` for inline navigation.

- Sizes `default`, `sm`, `lg` and sizes `icon`, `icon-sm`, and `icon-lg` are 44px tall on phone and shrink at `md`. The 24px `icon-xs` uses a pseudo-element to enlarge its touch target.
- Mark icons with `data-icon="inline-start"` or `data-icon="inline-end"` so the padding adjusts. Icon-only buttons need `aria-label`.
- `loading` shows a spinner and disables the button.
- To style a link as a button, pass `render={<a href="..." />}`, or put `buttonVariants({ variant, size })` on the anchor.

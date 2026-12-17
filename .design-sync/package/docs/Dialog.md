---
category: Overlays
---

A centred modal. For anything a phone user fills in, prefer `ResponsiveModal`, which becomes a bottom sheet below `md`.

Parts: `DialogTrigger`, `DialogContent` (includes the overlay, portal and close button), `DialogHeader`, `DialogTitle`, `DialogDescription`, `DialogFooter`, `DialogClose`.

- Control it with `open` and `onOpenChange`, or use `defaultOpen`.
- `DialogTrigger` and `DialogClose` take `render={<Button variant="outline" />}`; there is no `asChild`.
- Always include `DialogTitle`. `DialogContent showCloseButton={false}` hides the corner X.
- Footer order in code is cancel first, then the primary action.

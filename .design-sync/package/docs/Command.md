---
category: Overlays
---

A searchable list: the command palette and the platform picker. Parts: `CommandInput`, `CommandList`, `CommandEmpty`, `CommandGroup` (with `heading`), `CommandItem`, `CommandShortcut`, `CommandSeparator`, and `CommandDialog` for the palette in a modal.

- The root fills its container. Inside a page, add `h-auto` and a `max-w-*`; inside `PopoverContent`, set `p-0` on the content.
- `data-checked="true"` on a `CommandItem` shows the check mark unless the item contains a `CommandShortcut`.

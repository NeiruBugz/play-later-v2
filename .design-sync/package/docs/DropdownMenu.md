---
category: Overlays
---

A menu of actions on a trigger. To pick a value for a field, use `Select`.

Parts: `DropdownMenuTrigger`, `DropdownMenuContent`, `DropdownMenuItem` (`variant="destructive"`, `inset`), `DropdownMenuCheckboxItem`, `DropdownMenuRadioGroup` with `DropdownMenuRadioItem`, `DropdownMenuGroup`, `DropdownMenuLabel`, `DropdownMenuSeparator`, `DropdownMenuShortcut`, and `DropdownMenuSub` with `DropdownMenuSubTrigger` and `DropdownMenuSubContent`.

- The trigger takes `render={<Button variant="outline" />}`.
- `DropdownMenuLabel` must sit inside a `DropdownMenuGroup`.
- Put the destructive item last, after a separator.

---
category: Forms
---

Picks one value from a list. Parts: `SelectTrigger` (`size="sm"` available), `SelectValue`, `SelectContent`, `SelectItem`, `SelectGroup`, `SelectLabel`, `SelectSeparator`.

- Pass `items` (`{ value, label }[]`) to `Select`; without it `SelectValue` shows the raw value instead of the label.
- The trigger fits its content, so set a width.
- `SelectLabel` must sit inside a `SelectGroup`.

---
category: Forms
---

Form fields wired to react-hook-form: labels, descriptions and errors get their ids for you. `useForm` is exported beside it.

Parts: `FormField` (takes `control`, `name`, `render`), `FormItem`, `FormLabel`, `FormControl` (wraps exactly one control), `FormDescription`, `FormMessage` (shows the error).

- Spread the form object: `<Form {...form}>`, with your own `<form>` inside.
- For a static mock, `Label`, `Input` and a `text-destructive` line are enough.

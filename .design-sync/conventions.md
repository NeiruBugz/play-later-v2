# Building with Continue?

`Continue?` is a calm app that answers one question: which of the games you own to play next. Screens are quiet, warm and phone first.

## Setup

Wrap the whole tree once in `DesignSystemProvider`. It supplies the router context (`EmptyState` links fail without it), the theme that `Toaster` follows, and tooltips. Light is the default; for dark, put the class `dark` on `<html>`. Do not write `dark:` variants for colour, since every token already switches.

Compose with the `render` prop, as in `<DialogTrigger render={<Button variant="outline" />}>`. There is no `asChild`, except on `Command`. Dialogs, menus and popovers are controlled with `open` and `onOpenChange`, or opened with `defaultOpen`.

## Styling: Tailwind classes on tokens

The stylesheet is compiled, so only the classes in `components/bundle.css` exist. Arbitrary values such as `w-[313px]` do nothing: use `style` for those.

| For | Classes |
|---|---|
| Surfaces | `bg-background` page, `bg-card` raised, `bg-muted` quiet fill, `bg-popover` floating |
| Text | `text-foreground`, `text-muted-foreground`, `text-accent-text` links |
| Lines | `border border-border`, `divide-y divide-border` |
| Feedback text | `text-destructive`, `text-success`, `text-warning`, `text-info` |
| Type | `text-xs` to `text-5xl`, `font-medium`, `font-semibold`, `tabular-nums` |
| Space | `gap-*`, `p-*`, `space-y-*` in steps 1 to 6, 8, 10, 12, 16, 20, 24 |
| Shape | `rounded-lg` covers, `rounded-2xl` panels, `rounded-full` |
| Breakpoints | none for phone, then `sm:`, `md:`, `lg:` on layout classes |

- `font-display` (Zilla Slab) is for page titles, dialog and sheet titles, and the product name. All else is Geist.
- The plum accent (`bg-primary`) marks the one main button, the selected item and the Playing status. Never decoration.
- Game status is always `StatusChip`: Want, Playing, Done, Let go.
- Sentence case everywhere, no capitals for labels. Plain, friendly words; never push the player.
- On phone, touch targets are at least 44px (`min-h-11`). The components already do this.

## Icons and covers

Icons are Lucide, under `Icons`. Available: `ArrowLeft ArrowRight BookOpen Bookmark Check CheckCircle ChevronDown ChevronLeft ChevronRight ChevronUp Download ExternalLink Gamepad2 House InfoIcon LayoutGrid LayoutList Library ListOrdered ListPlus Minus Moon MoreHorizontal NotebookPen Package Pencil Play Plus Search Settings SlidersHorizontal Sparkles Star Sun Trash2 TriangleAlertIcon User X`. Size them with `size-4` or `size-5`.

Covers go through `GameCover`. Without artwork pass `src={null}`; it shows the game name on a quiet tile.

## Where to look

Read `components/<Name>/README.md` before using a component, `components/index.d.ts` for props, and `tokens.css` for colour values.

## Example

```jsx
const { Button, CoverTint, DesignSystemProvider, GameCover, PageHeader } = window.ContinueUI;

const Home = () => (
  <DesignSystemProvider>
    <main className="mx-auto flex max-w-3xl flex-col p-4">
      <PageHeader title="Tonight" />
      <CoverTint tint={{ hue: 250, chroma: 0.04 }} variant="panel" className="rounded-2xl p-5">
        <div className="flex items-start gap-4">
          <GameCover src={null} name="Hollow Knight" size="xs" className="w-20" />
          <div className="flex flex-1 flex-col gap-3">
            <h2 className="text-2xl font-semibold">Continue Hollow Knight?</h2>
            <div className="flex flex-wrap gap-2">
              <Button>Log time</Button>
              <Button variant="outline">Not tonight</Button>
            </div>
          </div>
        </div>
      </CoverTint>
    </main>
  </DesignSystemProvider>
);
```

# design-sync notes

Syncs `savepoint-tanstack/src/shared/ui` to the artifact in `artifact.json`. Shape `package`, no Storybook.

## How the build works

- The app has no library build, so `package/` makes one: `build.mjs` (the `buildCmd`) compiles `src/index.ts` with the app's own Vite, Tailwind and TypeScript through a `node_modules` symlink. Run `pnpm install` first. No app code is changed for the sync.
- `src/components.ts` lists the 38 components that get a card. It is the types entry, and the converter makes one card per PascalCase export in it. Parts (`DialogHeader`) are exported from `src/index.ts` only. A new component in `shared/ui` goes into both files, and needs a preview and a doc.
- `docs/<Name>.md` holds `category:` (the group) and usage notes. `build.mjs` appends the source of `previews/<Name>.tsx`, because the converter adds no examples to a component that has a doc. So run `buildCmd` after every change to a doc or a preview.
- Do not set `srcDir`: pointing it at `shared/ui` puts `ImageLightbox` in a group of its own, from its folder, instead of its `category`.
- `src/styles.css` safelists the token and layout utilities a design may use. Classes outside it and outside the app's source do not exist in the bundle.
- `virtual:app-icons` holds the Lucide icons the app imports, exported as `Icons`.
- The Google Fonts URL is read from `src/routes/__root.tsx`.
- `dtsPropsFor` covers props whose shape the extractor hides behind a name (`action`, `options`, `tint`, `images`, the form object).

## Previews

- Cards put each cell in a box with `transform`, which becomes the containing block for `position: fixed`. `StickyFooter` therefore gets a `minHeight`, which a design does not need.
- Tailwind does not scan the previews: a class that is neither in the app nor in the safelist does nothing there. Use `style`.
- `GameCover` gets `src={null}`: pictures from other sites do not load on the artifact's page, and it rewrites data URIs.
- Overlays use `cardMode: "single"`. Below 768px wide a card shows the phone sizes.
- `UndoToastBody` and toasts expire, so previews pass a very long duration.

## Known warnings, safe to ignore

- `[RENDER_THIN]` for `LogoMark` (an SVG with no text), `Toaster`, `ImageLightbox` and `ResponsiveModal` (they render in a portal).
- `[TOKENS_MISSING]` for `--available-height`, `--anchor-width`, `--transform-origin` (Base UI sets them at runtime) and `--tw`.
- `[FONT_REMOTE]`: fonts come from Google Fonts.

## What the previews are good for

The sync ships what the app has, so a broken preview can be an app bug: check the app's source before changing the preview. The first sync found four that way (command highlight, `EmptyState` icon, outline links, the close icon of `ImageLightbox` in dark mode), all fixed in `shared/ui`. Look at the cards in dark mode too: the capture only shows light.

## Re-sync risks

- A renamed or removed export in `shared/ui` breaks `package/src/index.ts`.
- The `dtsPropsFor` bodies are written by hand: compare them with the source when those components change.
- `conventions.md` names icons, classes and tokens: check them against the fresh build.
- `src/design-system-provider.tsx` builds the router and theme context by hand, so it depends on `shared/lib/theme` and on TanStack Router's API.

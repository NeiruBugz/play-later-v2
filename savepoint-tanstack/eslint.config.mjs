import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import betterTailwindcss from "eslint-plugin-better-tailwindcss";
import boundaries from "eslint-plugin-boundaries";
import jestDom from "eslint-plugin-jest-dom";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import testingLibrary from "eslint-plugin-testing-library";
import tseslint from "typescript-eslint";

// Class restrictions are regexes matched against a single class token. START
// lets a restriction match through variants (`md:`, `hover:`) and `!`.
const START = "(?:^|[:!])";
const COLOR_UTILITIES =
  "(?:bg|text|border|border-[xytblrse]|ring|ring-offset|outline|fill|stroke|from|via|to|shadow|accent|caret|decoration|divide|placeholder)";
const PALETTE =
  "(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)";
const SPACING_UTILITIES =
  "(?:p|px|py|pt|pr|pb|pl|ps|pe|m|mx|my|mt|mr|mb|ml|ms|me|gap|gap-x|gap-y|space-x|space-y)";

// Raw palette colors the design may still use. Empty on purpose: the last one
// (rating-input amber) is retired by spec 027 slice 13. `black`/`white` are not
// palette colors here: they are the scrim and over-cover text colors.
const ALLOWED_PALETTE_CLASSES = [];
const PALETTE_ALLOW_LIST = ALLOWED_PALETTE_CLASSES.length
  ? `(?!(?:${ALLOWED_PALETTE_CLASSES.join("|")})(?:$|/))`
  : "";

const PIXEL_FONT_SIZE = {
  pattern: `${START}text-\\[\\d*\\.?\\d+px\\]`,
  message:
    "Arbitrary pixel font sizes are banned. Use the text-xs floor or a stock text-* size.",
};
const ARBITRARY_COLOR = {
  pattern: `${START}${COLOR_UTILITIES}-\\[(?:color:)?(?:#|oklch|oklab|rgba?|hsla?|hwb|lab|lch|color\\()`,
  message:
    "Hex and arbitrary color values are banned. Use a semantic token from src/styles.css.",
};
const PALETTE_COLOR = {
  pattern: `${START}${PALETTE_ALLOW_LIST}${COLOR_UTILITIES}-${PALETTE}-\\d{2,3}(?:/\\d+)?$`,
  message:
    "Raw palette colors are banned. Use a semantic token from src/styles.css.",
};
const ACCENT_UTILITIES =
  "(?:bg|text|border|ring|ring-offset|outline|fill|stroke|from|via|to|decoration|divide|shadow|caret|accent)";
const ACCENT_CLASS = {
  pattern: `${START}${ACCENT_UTILITIES}-(?:primary|accent-text)(?:-foreground)?(?:/[\\w.]+)?$`,
  message:
    "Accent classes are reserved for the primary button, selected or active items, Playing, focus and links (spec 027 2.9). Use a neutral token, or add the file to ACCENT_ALLOWED_FILES in eslint.config.mjs with that reason.",
};
// Every file allowed to draw with the accent, and why (functional spec 2.9).
const ACCENT_ALLOWED_FILES = [
  // primary button and link variants
  "src/shared/ui/button.tsx",
  "src/shared/ui/badge.tsx",
  // selected state
  "src/shared/ui/checkbox.tsx",
  "src/shared/ui/switch.tsx",
  // primary action: the centre "Log" button and the sidebar "Log" button
  "src/widgets/app-bottom-nav/ui/app-bottom-nav/app-bottom-nav.tsx",
  "src/widgets/app-sidebar/ui/app-sidebar/app-sidebar.tsx",
  // selected or active filter chip, active-filter count, active toggle
  "src/features/filter-library/ui/status-lens/status-lens.tsx",
  "src/features/filter-library/ui/mobile-filter-bar/mobile-filter-bar.tsx",
  "src/features/filter-library/lib/status-config.ts",
  // Up Next marker (active queue position) and the selected status check
  "src/entities/library-item/ui/queue-marker/queue-marker.tsx",
  "src/entities/library-item/ui/status-picker/status-picker.tsx",
];

const RETIRED_CLASSES = [
  {
    pattern: `${START}-?${SPACING_UTILITIES}-(?:xs|sm|md|lg|xl|2xl|3xl|4xl|5xl)$`,
    message:
      "Retired semantic spacing. Use the stock numeric scale (p-4, gap-2, ...).",
  },
  {
    pattern: `${START}(?:heading-[\\w-]+|body-[\\w-]+|text-display|text-h[123]|text-body|text-caption)$`,
    message:
      "Retired semantic type class. Use stock text-* sizes and font-* weights.",
  },
  {
    pattern: `${START}shadow-paper[\\w-]*$`,
    message: "Retired shadow. Use a stock shadow-* utility.",
  },
  {
    pattern: `${START}duration-(?:normal|slow)$`,
    message: "Retired duration. Use a stock duration-* value.",
  },
  {
    pattern: `${START}(?:font-serif|terminal-label)$`,
    message:
      "Retired class. Section labels are plain sentence-case text; there is no serif face.",
  },
];

const noRestrictedClasses = (...restrictions) => [
  "error",
  { restrict: [...RETIRED_CLASSES, ...restrictions] },
];

// `no-restricted-syntax` is one rule, so every selector lives in this list and
// the per-file exemptions below repeat the parts they keep.
const AS_CHILD_RESTRICTION = {
  selector: "JSXAttribute[name.name='asChild']",
  message:
    "asChild is a Radix API. Use Base UI's `render` prop (e.g. <Trigger render={<a href=... />} />), or buttonVariants() on the link itself.",
};
const INLINE_COLOR_STYLE_RESTRICTION = {
  selector:
    "JSXAttribute[name.name='style'] ObjectExpression > Property[key.name=/^(color|background|backgroundColor|borderColor|fill|stroke)$/][value.type='Literal']:not([value.value=/^var\\(/])",
  message:
    "Inline color styles are banned. Use a semantic token class, or a CSS-variable-only style such as { color: `var(--status-${x})` }.",
};
const noRestrictedSyntax = (...restrictions) => [
  "error",
  AS_CHILD_RESTRICTION,
  ...restrictions,
];

export default tseslint.config(
  {
    ignores: [
      "node_modules/**",
      "packages/core/src/generated/**",
      "dist/**",
      ".output/**",
      "dist-lambdas/**",
      "build/**",
      "coverage/**",
      ".tanstack/**",
      "src/routeTree.gen.ts",
      "eslint.config.mjs",
      "prettier.config.mjs",
      "vite.config.ts",
    ],
  },
  {
    files: ["packages/core/src/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: "^(?!\\.{1,2}/|zod$)|savepoint-tanstack",
              message:
                "Keep app, framework and transport dependencies outside core.",
            },
          ],
        },
      ],
      "no-restricted-syntax": [
        "error",
        "ImportExpression",
        "CallExpression[callee.name='require']",
      ],
    },
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["test/**/*.{ts,tsx,mjs,cjs,js}", "**/*.config.{ts,mjs,cjs,js}"],
    languageOptions: {
      globals: {
        console: "readonly",
        process: "readonly",
        Buffer: "readonly",
        __dirname: "readonly",
        __filename: "readonly",
        global: "readonly",
        setTimeout: "readonly",
        clearTimeout: "readonly",
        setInterval: "readonly",
        clearInterval: "readonly",
      },
    },
  },
  {
    plugins: {
      "react-hooks": reactHooks,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
    },
  },
  // Component sidecar convention enforcement.
  //
  // `.tsx` files export components only; component-unique value exports
  // (helpers, constants, objects) live in a `<name>.utility.ts` sidecar and
  // types in `<name>.type.ts`. `allowConstantExport: false` makes the rule
  // flag every non-component value export, not just functions — that is the
  // mechanical half of the convention. The other half (non-exported internals
  // + types, which react-refresh cannot see) is prescribed in
  // .claude/rules/tanstack/components.md.
  {
    files: ["src/**/*.{ts,tsx}"],
    plugins: {
      "react-refresh": reactRefresh,
    },
    rules: {
      "react-refresh/only-export-components": [
        "error",
        { allowConstantExport: false, allowExportNames: [] },
      ],
    },
  },
  // TanStack file-based routes are framework-canonical: each route file
  // exports `const Route = createFileRoute(...)({ component: LocalComponent })`
  // and defines its thin route component locally. react-refresh cannot fast-
  // refresh that shape (the file's only export is the non-component `Route`),
  // and the shape is mandated by the router's file-based codegen + the thin-
  // route convention (routes.md) — so it is exempt, like shadcn primitives.
  {
    files: ["src/routes/**/*.{ts,tsx}"],
    rules: {
      "react-refresh/only-export-components": "off",
    },
  },
  // `src/shared/ui/**` is shadcn-derived primitives only (see shared.md). Those
  // primitives canonically export a `Component + variants` pair
  // (`Button`/`buttonVariants`, …); flagging that would force divergence from
  // the shadcn registry / CLI re-add workflow. Exempt the layer.
  {
    files: ["src/shared/ui/**/*.{ts,tsx}"],
    rules: {
      "react-refresh/only-export-components": "off",
    },
  },
  {
    files: ["**/*.test.ts", "**/*.test.tsx", "**/*.spec.ts", "**/*.spec.tsx"],
    plugins: {
      "testing-library": testingLibrary,
      "jest-dom": jestDom,
    },
    rules: {
      "testing-library/await-async-queries": "error",
      "testing-library/no-await-sync-queries": "error",
      "testing-library/no-debugging-utils": "warn",
      "testing-library/prefer-screen-queries": "error",
      "testing-library/no-container": "error",
      "testing-library/no-node-access": "error",
      "jest-dom/prefer-checked": "error",
      "jest-dom/prefer-enabled-disabled": "error",
      "jest-dom/prefer-required": "error",
      "jest-dom/prefer-to-have-attribute": "error",
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
  // Tests that assert `<Link>` rendering by walking from the rendered text
  // up to its closest ancestor anchor are an idiomatic pattern when the
  // router is mocked to plain `<a>` (precedent: `command-palette.test.tsx`,
  // `library-card-menu.test.tsx`). `.closest()` is the cleanest assertion
  // shape — `no-node-access` is intentionally relaxed for these files.
  {
    files: [
      "src/features/command-palette/ui/command-palette/command-palette.test.tsx",
      "src/features/command-palette/ui/game-result-item/game-result-item.test.tsx",
      "src/features/command-palette/ui/palette-navigation-group/palette-navigation-group.test.tsx",
      // Detects italic body text via closest("em") — bare <em> has no accessible
      // role, so direct DOM traversal is the only viable approach.
      "src/widgets/game-detail/ui/journal-feed/journal-feed.test.tsx",
    ],
    rules: {
      "testing-library/no-node-access": "off",
    },
  },
  // Radix's `asChild` is gone; Base UI composes through `render`. Inline color
  // styles are banned too (CSS-variable-only dynamic styles stay allowed).
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": noRestrictedSyntax(
        INLINE_COLOR_STYLE_RESTRICTION
      ),
    },
  },
  // Tailwind class guardrails (spec 027). `styles.css` carries stock tokens
  // only; these rules keep the retired custom layer, arbitrary type sizes and
  // hard-coded colors from coming back. Default callee/attribute detection
  // already covers className, cn, cva, clsx and twMerge.
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}"],
    plugins: { "better-tailwindcss": betterTailwindcss },
    settings: {
      "better-tailwindcss": { entryPoint: "src/styles.css" },
    },
    rules: {
      "better-tailwindcss/no-unknown-classes": [
        "error",
        {
          // Marker classes consumed by selectors, not generated by Tailwind:
          // `dark` is matched by the `dark` custom variant, `toaster` by sonner.
          ignore: ["^dark$", "^toaster$"],
        },
      ],
      "better-tailwindcss/no-conflicting-classes": "error",
      "better-tailwindcss/no-restricted-classes": noRestrictedClasses(
        PIXEL_FONT_SIZE,
        ARBITRARY_COLOR,
        PALETTE_COLOR,
        ACCENT_CLASS
      ),
    },
  },
  {
    files: ACCENT_ALLOWED_FILES,
    rules: {
      "better-tailwindcss/no-restricted-classes": noRestrictedClasses(
        PIXEL_FONT_SIZE,
        ARBITRARY_COLOR,
        PALETTE_COLOR
      ),
    },
  },
  // FSD layer boundary enforcement — applies only to src/**
  //
  // Design (Slice 23 remediation):
  //
  // 1. LAYER DIRECTION: app > routes > widgets > features > entities > shared.
  //    Lower never imports upper.
  //
  // 2. ROUTES → APP: `routes/__root.tsx` legitimately wires the app shell
  //    (ErrorBoundary, SavepointThemeProvider, CSS side-effect). Allowing
  //    routes→app is cleaner than relocating root-shell providers into a
  //    different layer. The rule allows it.
  //
  // 3. SAME-LAYER BARREL RE-EXPORTS: `app/index.ts` and `widgets/index.ts`
  //    re-export their own slices — these are same-layer barrel imports, NOT
  //    cross-slice violations.
  //
  // 4. FEATURES: cross-slice feature→feature imports are forbidden. Same-slice
  //    intra-feature imports (barrel re-exports, ui→model, etc.) are allowed
  //    by using the per-slice capture group and requiring the `slice` capture
  //    value to match (via Handlebars `{{from.captured.slice}}`).
  //
  // 5. ENTITIES: same as features — cross-slice forbidden, same-slice allowed.
  //
  // 6. WIDGETS → WIDGETS: composition IS allowed per documented policy
  //    (widgets.md). The linter does not forbid it; carve-outs are tracked in
  //    DIVERGENCES.md (human + code-review discipline, not linter-enforced).
  {
    files: ["src/**/*.ts", "src/**/*.tsx"],
    plugins: {
      boundaries,
    },
    settings: {
      // Without an explicit resolver, eslint-plugin-boundaries falls back to
      // the bundled node resolver, which cannot resolve the `@/`, `#/`, and
      // `@env` TypeScript path aliases. The target of every aliased import
      // then resolves to nothing, so boundaries/dependencies silently allows
      // it. The TS resolver reads tsconfig `paths`, making aliased imports
      // visible to the rule. Regression-guarded by test/eslint/.
      "import/resolver": {
        typescript: {
          project: new URL("./tsconfig.json", import.meta.url).pathname,
        },
        node: true,
      },
      "boundaries/ignore": [
        "**/*.test.ts",
        "**/*.test.tsx",
        "**/*.spec.ts",
        "**/*.spec.tsx",
      ],
      // Enable legacy Handlebars template syntax (`${from.slice}`) in
      // captured-value matchers. Required for same-slice allow rules where the
      // `to` captured value must match the `from` captured value.
      "boundaries/legacy-templates": true,
      "boundaries/elements": [
        // app and widgets: no per-slice capture — all internal re-exports allowed.
        { type: "app", pattern: "src/app/**/*", mode: "file" },
        { type: "routes", pattern: "src/routes/**/*", mode: "file" },
        { type: "widgets", pattern: "src/widgets/**/*", mode: "file" },
        // features and entities: per-slice capture so cross-slice can be
        // distinguished from same-slice (barrel re-exports, intra-slice) imports.
        {
          type: "feature",
          pattern: "src/features/([^/]+)/**/*",
          capture: ["slice"],
          mode: "file",
        },
        {
          type: "entity",
          pattern: "src/entities/([^/]+)/**/*",
          capture: ["slice"],
          mode: "file",
        },
        { type: "shared", pattern: "src/shared/**/*", mode: "file" },
        // lambdas: standalone AWS handler entry points. Imported by nothing.
        { type: "lambdas", pattern: "src/lambdas/**/*", mode: "file" },
      ],
    },
    rules: {
      "boundaries/dependencies": [
        "error",
        {
          default: "disallow",
          rules: [
            // ── app ────────────────────────────────────────────────────────
            // app/index.ts re-exports its own slices (same-type). app may
            // also import down from all layers.
            {
              from: "app",
              allow: [
                "app",
                "routes",
                "widgets",
                "feature",
                "entity",
                "shared",
              ],
            },
            // ── routes ─────────────────────────────────────────────────────
            // routes/__root.tsx imports @/app (ErrorBoundary, theme provider,
            // CSS side-effect). Allow routes→app for the root-shell seam.
            {
              from: "routes",
              allow: ["app", "widgets", "feature", "entity", "shared"],
            },
            // ── widgets ────────────────────────────────────────────────────
            // Widget→widget composition is ALLOWED by policy (widgets.md).
            // Carve-outs must be documented in DIVERGENCES.md.
            {
              from: "widgets",
              allow: ["widgets", "feature", "entity", "shared"],
            },
            // ── features ───────────────────────────────────────────────────
            // Cross-slice feature→feature imports are FORBIDDEN.
            // Same-slice imports are allowed (barrel re-exports, intra-slice
            // model/ui/api cross-references within the same feature).
            {
              from: "feature",
              allow: [
                // Same-slice only: captured "slice" value must match.
                // `${from.slice}` is the legacy template form; legacyTemplates
                // setting is enabled so this resolves to the `from` element's
                // captured `slice` value at evaluation time.
                ["feature", { slice: "${from.slice}" }],
                "entity",
                "shared",
              ],
            },
            // ── entities ───────────────────────────────────────────────────
            // Cross-slice entity→entity imports are FORBIDDEN.
            {
              from: "entity",
              allow: [
                // Same-slice only: captured "slice" value must match.
                ["entity", { slice: "${from.slice}" }],
                "shared",
              ],
            },
            // ── lambdas ────────────────────────────────────────────────────
            // Handlers compose feature workers, entity queries and shared
            // code, and import sibling lambdas helpers. No other layer allows
            // `lambdas` as a target, so none may import a handler. Which feature files are reachable is
            // narrowed by the no-restricted-imports block below.
            {
              from: "lambdas",
              allow: ["lambdas", "feature", "entity", "shared"],
            },
            // ── shared ─────────────────────────────────────────────────────
            {
              from: "shared",
              allow: ["shared"],
            },
          ],
        },
      ],
      "boundaries/no-unknown": "off",
      "boundaries/no-unknown-files": "off",
    },
  },
  // Core entries that carry the Prisma runtime have no `.server` suffix, so
  // import protection cannot keep them out of the browser. Only server modules
  // may import their values; everyone else is limited to `import type`.
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: [
      "**/*.server.ts",
      "**/*.worker.ts",
      "src/lambdas/**",
      "**/*.test.{ts,tsx}",
    ],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          paths: [
            "db",
            "library",
            "journal",
            "suggestions",
            "analytics",
            "prisma",
          ].map((entry) => ({
            name: `@continue/core/${entry}`,
            allowTypeImports: true,
            message:
              "This entry loads the database runtime. Import it from a *.server.ts adapter, or use `import type`.",
          })),
        },
      ],
    },
  },
  // Lambda handlers run outside the TanStack Start runtime: no React, no
  // TanStack, no Better Auth, no UI layers, and from features only the
  // `api/*.worker` modules (feature barrels and server-fn wrappers pull in
  // the Start runtime).
  {
    files: ["src/lambdas/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["react", "react/*", "react-dom", "react-dom/*"],
              message: "Lambda handlers must not import React.",
            },
            {
              group: ["@tanstack/*"],
              message:
                "Lambda handlers run outside TanStack Start. Import a feature worker instead.",
            },
            {
              group: ["better-auth", "better-auth/*"],
              message: "Lambda handlers must not import Better Auth.",
            },
            {
              group: ["@/routes", "@/routes/**", "@/widgets", "@/widgets/**"],
              message: "Lambda handlers must not import UI layers.",
            },
            {
              group: ["@/app", "@/app/**"],
              message: "Lambda handlers must not import the app layer.",
            },
            {
              // Regex, not a negated glob: gitignore semantics cannot re-include
              // a file whose parent directory the glob already excluded.
              regex:
                "^@/features(?!/[^/]+/(?:api/[^/]+\\.worker|model/[^/]+)$)",
              message:
                "Lambda handlers may import only `@/features/<slice>/api/*.worker` and `@/features/<slice>/model/*` from features.",
            },
          ],
        },
      ],
    },
  },
  prettier
);

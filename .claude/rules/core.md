---
paths:
  - "packages/core/**/*"
---

# Rules — `@continue/core` (shared server core)

Private workspace package shared by the web app (`savepoint-tanstack/`) and the
future MCP service. It holds library, journal, IGDB-mapping, year-review and
suggestion logic. Schema, migrations and the Prisma CLI stay in the app.

- **Rule:** every function that touches the database takes `db: PrismaClient` (or a `Prisma.TransactionClient` / `Pick<…>`) as its **first** argument; core never creates a client, pool or adapter. **Why:** each service owns its own connection lifecycle.
- **Rule:** core imports only relative paths and `zod`. No app aliases (`@/`, `#/`, `@env`), React, TanStack, Better Auth, AWS SDK or transport code. **Why:** keeps it loadable by any Node service; enforced by `no-restricted-imports` in `savepoint-tanstack/eslint.config.mjs`, locked by `savepoint-tanstack/test/eslint/core-boundaries.test.ts`.
- **Rule:** relative imports carry the `.js` extension (`./db.js`). **Why:** core compiles with `module: NodeNext`; extensionless imports break the emitted ESM.
- **Rule:** failures throw the `AppError` subclasses from `src/errors.ts`; logging goes through an optional callback parameter (see `ReleaseWarning` in `src/igdb/release-date.ts`), never a logger import. **Why:** the caller owns logging and transport.
- **Rule:** a new entry point is added to `package.json` `exports` with both a `@continue/source` target (`./src/…ts`, used by Vitest) and `types`/`import` targets in `./dist/`, then exercised in `test/import.mjs`. If it loads the Prisma runtime, also add it to the browser-import restriction in `savepoint-tanstack/eslint.config.mjs` and `test/eslint/core-runtime-imports.test.ts`. **Why:** the export map is the single list of entries (foot-gun #14, #15).
- **Rule:** keep browser-safe values (enums, constants, pure functions, zod schemas) in entries that never import `db.js` at runtime (`enums`, `igdb`, `errors`, `up-next`, `analytics/pure`, `journal/types`, `suggestions/model`). **Why:** client code may import only those.
- **Rule:** after editing core, run `pnpm --filter @continue/core build` (or keep `pnpm --filter @continue/core dev` running) before `typecheck`, `dev` or `build`. Vitest reads source and does not need it. **Why:** foot-gun #15.
- **Rule:** tests for core logic stay in `savepoint-tanstack/` (unit tests next to the adapter, integration tests in `test/integration/`). **Why:** the harnesses (mocked Prisma, isolated Postgres) live there.

## See also

- [`tanstack/entities.md`](./tanstack/entities.md): the app-side adapter rule
- [`../../savepoint-tanstack/FOOT-GUNS.md`](../../savepoint-tanstack/FOOT-GUNS.md): #14, #15
- [`../../docs/superpowers/specs/2026-12-28-continue-shared-core-design.md`](../../docs/superpowers/specs/2026-12-28-continue-shared-core-design.md): design

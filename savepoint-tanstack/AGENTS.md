# SavePoint app and workers

Read [CLAUDE.md](CLAUDE.md) for architecture and [CONTEXT.md](CONTEXT.md) for data access and privacy terminology. Before editing, open the matching files in [the shared rule index](../.claude/rules/tanstack/README.md). Match their `paths` against repository-relative paths. Codex needs to read these files explicitly.

## Change map

- For `src/app`, `routes`, `widgets`, `features`, `entities` and `shared`, read the corresponding layer file in `.claude/rules/tanstack/`. Also check `components.md`, `server-fns.md`, `errors.md` and `testing.md` when applicable.
- Keep routes focused on composition. Use entity queries for reads and feature server functions for mutations. Resolve identity on the server with `requireUserId()` and enforce privacy in entity queries. UI hints alone cannot protect data.
- Read [FOOT-GUNS.md](FOOT-GUNS.md) before changing loaders, server functions or environment schemas. Keep `createServerFn` exports in ordinary `.ts` files and server-only imports behind the server boundary. Leave `src/routeTree.gen.ts` to the router generator.
- Respect ESLint layer boundaries. Move reusable logic into an entity or shared module instead of importing a sibling feature.
- Check `env.ts`, `env.core.ts` and `env.lambda.ts` for the relevant runtime. Keep web-only requirements out of worker configuration. Update `.env.example` when settings change.
- Prisma schema and migrations belong in `prisma/`. For schema changes run `prisma:migrate --name <name>` against local Postgres, inspect the SQL and run `prisma:generate`. Include the migration.

## Tests and checks

Prefix scripts below with `pnpm --filter savepoint-tanstack` from the workspace root.

1. Follow red, green, refactor for behavior changes. Run the failing test first. Reference the failing-test commit in the PR when preparing a feature slice.
2. Use `test:unit <path>` for isolated logic and components. Use `test:integration <path>` with local PostgreSQL for persistence and privacy invariants. Preserve canary and ESLint boundary regression tests.
3. Run `typecheck`, `lint` and `format:check` for code changes. Run `test:coverage` for the full test gate. Check `build` for web bundling changes and run `build:lambdas` followed by `smoke:lambdas` for workers or shared worker dependencies.

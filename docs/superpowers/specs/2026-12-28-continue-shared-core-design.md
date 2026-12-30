# Continue? shared core design

## Intent and release boundary

Stage 1 lets two independently deployed services enforce the same game library rules. Ship the existing web app and workers against a private server package with no observable product, schema or permission changes. A clean checkout must work without registry credentials for our own code. No production operations are part of design verification.

Stage 2 gets a separate design after extraction. The chosen target is a remote multi-user MCP service on AWS Lambda behind API Gateway, able to handle authorized requests while the Vercel app is down. It shares PostgreSQL and identity infrastructure, so those remain common failure points. No synchronous calls to the web app for domain operations. Each deployment carries its own core build and can roll back while the database remains compatible.

The MVP includes discovery, adding games, statuses, hours, notes, individual playthroughs, analytics and recommendations. Each connection defaults to library reads, adding games and updating statuses, time management and creating or editing notes. Reading private notes and deleting data default off. New capabilities must respect those choices. In particular, writing a note must not reveal its previous text through responses, errors, search or analytics. Stage 2 will specify OAuth, revocation, permissions for individual playthrough actions, time reconciliation, tool contracts, deployment and infrastructure. No MCP endpoints, settings UI, OAuth changes or AWS resources in stage 1.

## Approaches

We chose a standalone AWS service for deployment and failure isolation. Embedding MCP in Vercel would simplify operations but couple availability. A public HTTP API plus MCP adapter adds an independently maintained contract before another client needs it.

We chose a private pnpm package consumed via `workspace:*`. A private registry would allow explicit version pins across repositories but requires publication and credential management. Here the Git revision and lockfile select the source. CI builds it with each consumer. No package publication or runtime package downloads.

## Stage 1 design

Keep the existing application directory. Register `packages/core` as `@continue/core` in the [workspace](../../../pnpm-workspace.yaml) and depend on it explicitly from [the app](../../../savepoint-tanstack/package.json). The following boundaries are proposed implementation decisions.

- Export narrow server-only ESM entry points with TypeScript declarations. Compile to dist before consumer builds and support clean local startup plus watch/rebuild during development. Declare direct dependencies locally. Keep generated files out of Git. No app aliases, UI, TanStack, Better Auth, MCP SDK or platform environment imports in core.
- Keep the [schema](../../../savepoint-tanstack/prisma/schema.prisma), migrations and Prisma CLI configuration under the existing app owner for this stage. Change generator output to an ignored directory inside core. Generate once before core compilation from the existing schema. Provide an explicit server database entry point for the generated client and types. Update all consumers, mocks, tooling and ignore rules together. Do not leave a second client or duplicate migration pipeline. Keep browser-safe values and types separate from runtime database imports.
- Each runtime owns environment validation, pool lifetime, logging and external service credentials. Inject a configured database client and any necessary external adapters into core. Keep transaction boundaries inside the operation that owns them. Never create a pool per operation. Keep IGDB transport in the app for now, extracting shared search normalization and game mapping where they exist.
- Web routes and server functions retain session resolution, request parsing, presentation, cache invalidation and error translation. Pass a trusted actor ID separately from validated input. Core enforces ownership, visibility, business validation and transaction invariants for every shared operation. Preserve existing error categories and undo results. No generic unrestricted database query interface for agents.
- Keep thin entity adapters where needed to preserve existing imports and layer rules. Move each operation and its relevant tests together, then remove the old implementation. Leave unrelated social, account, import and UI code in place.

## Extraction slices and acceptance

1. Establish the build graph, database entry point and one end-to-end library read. A Node smoke consumer outside the web import graph must load the built package with no web environment or web server. Test a second user's inaccessible data.
2. Move existing game lookup mapping, library listing/filtering, add, status and Up Next operations with their transactional helpers. Verify duplicates, queue ordering, undo and status transitions. Entering Playing creates exactly one numbered playthrough. Leaving closes the current one.
3. Move existing playthrough and journal operations used for sessions, notes, time and ratings. Verify private visibility, ownership, association with the current playthrough, and minute totals on creation, edit and removal against existing behavior. Keep Steam data distinct. New historical editing, backdating and time-setting semantics belong to stage 2.
4. Move reusable year-review facts and owned-backlog suggestion queries and calculations. Preserve time zones, exclusions, reasons and limits. Leave page rendering and unrelated feeds in the app. New arbitrary date ranges and agent-specific ranking belong to stage 2.

Characterize behavior before moving it. Where current behavior differs from an expected invariant, record it and resolve separately before changing semantics. A slice is complete when the web path uses the shared implementation, equivalent fixtures produce equivalent results, and no reverse dependency or client-side server import exists.

## Delivery and verification

Extend [PR checks](../../../.github/workflows/pr-checks-tanstack.yml) to cover core paths, workspace and build config. Include core tests in coverage and enforce package boundaries. Review [deployment](../../../.github/workflows/deploy.yml) path filters and build order for affected worker artifacts. Ensure Vercel includes workspace files outside its app root and invalidates builds on core changes. Verify this with a preview before rollout. Keep one migration owner. Stage 2 must run both service checks for shared changes and support compatible staggered deploys.

From the repository root verify frozen installation, generation, compilation, local startup and a clean production build. Run focused unit and local PostgreSQL integration tests, then the app's `typecheck`, `lint`, `format:check`, `test:coverage`, `build`, `build:lambdas` and `smoke:lambdas` scripts through pnpm. Check packaged workers without source-tree dependencies and inspect browser output for database code. Revert the affected artifact or extraction commit on regression. No data rollback should be necessary.

The builder may choose compiler, export names, fixture layout and adapter signatures within these boundaries. Keep each slice independently testable.

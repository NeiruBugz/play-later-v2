# SavePoint

[![PR Code Quality](https://github.com/NeiruBugz/play-later-v2/actions/workflows/pr-checks-tanstack.yml/badge.svg)](https://github.com/NeiruBugz/play-later-v2/actions/workflows/pr-checks-tanstack.yml)

SavePoint helps players decide what to play next and remember what they played. Import a Steam library or search IGDB, organize a backlog, record playthroughs and journal entries, and revisit the year in games.

## Run locally

Use Node.js 22 (as in CI), pnpm 10.11.0 (pinned in [package.json](package.json)) and Docker Compose. Run commands from the repository root.

```sh
pnpm install --frozen-lockfile
docker compose up -d --wait
cp -n savepoint-tanstack/.env.example savepoint-tanstack/.env
```

Edit `savepoint-tanstack/.env` before continuing. The optional root `.env` configures Docker Compose only. If you override its defaults, update the app's connection settings too.

| Setting | Local setup |
| --- | --- |
| PostgreSQL | With Compose defaults, use `postgresql://postgres:postgres@localhost:6432/savepoint-db` for all four database URLs. Set both `POSTGRES_USER` and `POSTGRES_PASSWORD` to `postgres`. |
| Better Auth | Generate a private `BETTER_AUTH_SECRET` with `openssl rand -base64 32`. Set `BETTER_AUTH_URL=http://localhost:6060`. Configure `AUTH_COGNITO_*` for federated sign-in. |
| Game services | Supply `IGDB_CLIENT_ID` and `IGDB_CLIENT_SECRET` for game lookup and `STEAM_API_KEY` for Steam integration. Compose does not emulate these services. |
| Storage and sync | Keep the example LocalStack S3 settings and `STOREFRONT_SYNC_QUEUE=inline` for local development. |

Once PostgreSQL is ready, confirm both Prisma URLs point to your local database.

```sh
pnpm --filter savepoint-tanstack prisma:migrate:deploy
pnpm --filter savepoint-tanstack prisma:generate
pnpm --filter savepoint-tanstack dev
```

Open [SavePoint](http://localhost:6060). Compose also exposes [pgAdmin](http://localhost:5050) and LocalStack on port 4568. Stop the services with `docker compose down`.

## Shared server code

The web app consumes [@continue/core](packages/core/package.json) through `workspace:*`. The app owns the Prisma schema and migrations. Its `prisma:generate` command generates one client inside core and compiles the package. Web dev, web build and Lambda build run this step automatically. For core changes keep `pnpm --filter @continue/core dev` running in another terminal after generation.

Before release, run `node packages/core/test/import.mjs` after generation and `node savepoint-tanstack/scripts/check-browser-bundle.mjs` after the local production build. The Lambda smoke check unpacks each deployment zip outside the repository. Verify that the Vercel project includes workspace files outside the app directory and rebuilds on a core-only change in preview. Roll back a regression by redeploying the previous compatible artifact for the affected service. This extraction changes no database tables.

## Repository map

| Path | Responsibility |
| --- | --- |
| [savepoint-tanstack/](savepoint-tanstack/) | TanStack Start web app, Better Auth, Prisma schema and migrations, tests and Lambda handlers |
| [infra/envs/](infra/envs/) | Terraform for Cognito and S3. **The dev root manages live production resources.** |
| [infra/stacks/storefront-sync/](infra/stacks/storefront-sync/) | Separate Terraform stack for background jobs using SQS and Lambda |
| [context/product/](context/product/) and [context/spec/](context/spec/) | Product direction, feature requirements, designs and implementation tasks |
| [docs/agents/](docs/agents/) | Issue tracking, triage and domain conventions |

The web app runs on Vercel with externally managed PostgreSQL. In SQS mode the web app queues Steam imports for background processing. See the [sync runbook](infra/docs/storefront-sync-runbook.md) for AWS setup and the [deployment workflow](.github/workflows/deploy.yml) for migrations and releases.

## Development and checks

Use `pnpm --filter savepoint-tanstack` before each script below. Integration tests require local PostgreSQL.

| Script | Purpose |
| --- | --- |
| `test:unit <path>` / `test:integration <path>` | Run a focused Vitest suite with a package-relative path |
| `test` / `test:coverage` | Run all suites without or with coverage |
| `typecheck`, `lint`, `format:check` | Check app and Lambda types, module boundaries and formatting |
| `build` | Generate Prisma Client and build the web app |
| `build:lambdas`, then `smoke:lambdas` | Bundle and smoke-test the workers |
| `prisma:migrate --name <name>` | Create a migration after editing the schema against a development database |

Pin dependencies with `pnpm --filter savepoint-tanstack add -E <package>` (use `-DE` for dev dependencies). See the [app checks](.github/workflows/pr-checks-tanstack.yml) and [infrastructure checks](.github/workflows/pr-checks-infra.yml) for the full PR gates.

## Working with Codex

Open the repository root in Codex. [AGENTS.md](AGENTS.md) describes the shared workflow. The [app guide](savepoint-tanstack/AGENTS.md) and [infrastructure guide](infra/AGENTS.md) cover their respective directories. For a task spanning both, name both areas in the prompt.

For example, try asking Codex to trace a Steam import from the UI through queue selection to the gather worker, list the relevant tests and leave files unchanged.

### Feature planning

Start with the [product context](context/product/). Each tool has its own feature workflow.

- **Codex** uses [Superpowers](https://github.com/obra/superpowers). Connect the plugin in Codex, then use `brainstorming` to agree on a design and `writing-plans` to plan implementation. Designs go in `docs/superpowers/specs/` and plans in `docs/superpowers/plans/`.
- **Claude Code** uses AWOS. Run `/awos:<step>` for **spec → tech → tasks → implement → verify**. The [commands](.awos/commands/) and [templates](.awos/templates/) produce artifacts in `context/spec/NNN-name/`. [Linear sync](.awos/commands/linear.md) tracks its state in each spec's `linear-sync.json`.

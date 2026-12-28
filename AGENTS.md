# SavePoint development

SavePoint is a personal game library, backlog and playthrough journal. The pnpm workspace contains one deployed web app and its workers. Terraform lives alongside it.

## Start here

- Check `git status --short --branch` and preserve unrelated local work. Run pnpm commands from the repository root. See [README.md](README.md#run-locally) for setup.
- Before changing application files, read [savepoint-tanstack/AGENTS.md](savepoint-tanstack/AGENTS.md). For Terraform or deployment changes read [infra/AGENTS.md](infra/AGENTS.md). Follow both for changes spanning the two.
- Use [CONTEXT-MAP.md](CONTEXT-MAP.md) for domain terminology and [context/spec/](context/spec/) for feature intent. Check the current source, package scripts and workflows when historical migration notes disagree with them.
- Keep secrets in local environment files. Use the tracked examples to describe configuration. Never include credentials, state files or real environment contents in diffs or reports.

## Workflow

- New features need a spec before implementation. Follow the existing numbered directory structure under `context/spec/`. For fixes, find the affected behavior and its regression tests.
- For AWOS requests, use the [repository skill](.agents/skills/awos/SKILL.md) and the requested file in [.awos/commands/](.awos/commands/). Interpret Gemini or Claude tool names as operations using available Codex tools for search, shell, editing and questions. Keep artifacts in the shared spec directory. Treat external sync as a separate action requiring user authorization.
- Keep app and infrastructure changes for one feature on the same branch. When creating branches use `feat/`, `fix/` or `chore/`. Use Conventional Commits and reference the spec directory in the first feature commit.
- Pin new packages with `pnpm --filter savepoint-tanstack add -E <package>` or `-DE` for dev dependencies. Include the pnpm lockfile change.
- For issue work consult [the tracker guide](docs/agents/issue-tracker.md) and [triage labels](docs/agents/triage-labels.md).

## Verification

Run focused checks for the affected area, review the diff and run `git diff --check`. For documentation changes verify relative links and script names against the workspace. Report what changed, checks run and any remaining verification gaps.

# SavePoint infrastructure

**Treat `infra/envs/dev` as production.** It owns the live Cognito pool and S3 bucket. The legacy `infra/envs/prod` root is unused. Local development uses Docker Compose at the repository root.

- Read [the infrastructure guide](CLAUDE.md) and inspect the target root before editing. For background jobs use the [storefront sync runbook](docs/storefront-sync-runbook.md). The sync stack has separate `shared` and `prod` roots.
- Check [PR validation](../.github/workflows/pr-checks-infra.yml) and [deployment](../.github/workflows/deploy.yml) when changing resources, IAM, worker configuration or release sequencing. Check the corresponding app handlers and environment schemas for contract changes.
- Run `terraform fmt -check -recursive` from `infra/`. In each affected root run `terraform init -backend=false`, `terraform validate` and `tflint` with the CI configuration. Review provider lockfile diffs.
- Keep routine validation local. Leave production applies to the deployment workflow. Never use apply, destroy or state changes as verification. Keep backend settings, credentials, plan files and state out of Git.

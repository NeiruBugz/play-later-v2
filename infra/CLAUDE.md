# SavePoint Infrastructure

Terraform IaC for SavePoint (AWS). `envs/` manages auth (Cognito) and storage (S3). **`envs/dev` is production** (the live pool Vercel production signs in through, and the avatar bucket); it has an S3 backend and is applied by CI. `envs/prod` is an unused root with no state (its `savepoint-prod` pool is empty). `stacks/storefront-sync/` is a separate, isolated stack (background Steam sync) with an S3 backend. Owner runbook for that stack: [`docs/storefront-sync-runbook.md`](./docs/storefront-sync-runbook.md).

## Versions
- Terraform: `>= 1.5.0`
- AWS provider: `~> 5.0`
- Default region: `eu-central-1`

## Key Commands
All commands run from an env directory, not repo root.

```bash
cd infra/envs/dev          # or prod
cp terraform.tfvars.example terraform.tfvars   # first-time only
terraform init
terraform plan
terraform apply
terraform output -json     # get values to copy into app .env.local
terraform destroy
```

CI: `.github/workflows/pr-checks-infra.yml` runs `terraform fmt -check -recursive`, `init -backend=false`, `validate` and `tflint` on all four roots (`envs/dev`, `envs/prod`, `stacks/storefront-sync/shared`, `stacks/storefront-sync/prod`) for PRs touching `infra/**`. Its `plan` job plans `stacks/storefront-sync/{shared,prod}` and `envs/dev` with the read-only `savepoint-ci-terraform-plan` role and posts a summary comment per root; `.github/workflows/deploy.yml` (job `apply-infra`, only when a push touches those roots) applies `stacks/storefront-sync/prod` and `envs/dev` on `main` with `savepoint-ci-terraform-apply` (environment `infra-production`), then ships the Lambda code; a failed apply skips the Lambda deploy. `envs/prod` is never planned or applied in CI.

## Environment Structure
```
envs/
  dev/    # development environment
  prod/   # production environment
```
Both envs use identical module composition. Differences are only in variable values.

## Module Inventory
| Module | Manages |
|---|---|
| `cognito` | User Pool, App Client, Hosted UI domain, optional Google IdP federation |
| `s3` | App-assets bucket (versioned, public-access-blocked, CORS, IAM RW policy) |

## Storefront-sync stack (spec 030)
`stacks/storefront-sync/` is independent of `envs/*` and never reads or touches them.

| Root | Manages |
|---|---|
| `shared/` | Account-wide IAM OIDC providers: Vercel (`https://oidc.vercel.com/<team-slug>`, Team issuer mode) and GitHub Actions. Import an existing GitHub provider instead of recreating it |
| `prod/` | Gather, enrich, achievements and year-review-close (spec 033) SQS queues plus DLQs, four Lambdas (stub code, real code shipped by `deploy-lambdas` in `deploy.yml`), event source mappings, 4 SSM SecureString secrets under `/savepoint/prod/storefront-sync/`, roles `savepoint-prod-vercel-sqs-send` and `savepoint-prod-github-lambda-deploy`; year-review sweep (spec 033, `schedule.tf`): EventBridge Scheduler schedule `savepoint-prod-year-review-sweep` (`cron(0 14 1-3 1 ? *)` UTC, static body `{"v":1,"kind":"sweep"}` to the close queue), its own SQS DLQ `savepoint-prod-storefront-year-review-sweep-schedule-dlq`, and execution role `savepoint-prod-year-review-sweep-scheduler` (trust `scheduler.amazonaws.com` + `aws:SourceAccount`/`aws:SourceArn`; `sqs:SendMessage` on the close queue and that DLQ only) |
| `modules/pipeline/` | The queues, Lambdas, IAM and SSM shared by `prod/` |

- Pins are exact: Terraform `= 1.14.6`, AWS provider `= 6.75.0`, archive `= 2.8.1`.
- Commands run from `stacks/storefront-sync/shared/` then `prod/`: `terraform init -backend-config=backend.hcl`, `terraform plan -out=plan.tfplan`, apply the saved plan. `backend.hcl` and `terraform.tfvars` are gitignored; copy from the `.example` files.
- Owner bootstrap wizard (runbook steps 1-7, resumable, `--dry-run`): `infra/scripts/storefront-sync-bootstrap.sh`; saves non-secret answers to the gitignored `stacks/storefront-sync/.bootstrap.env`.
- Region: `aws_region` and `aws_account_id` are committed in `prod/production.auto.tfvars` and `shared/production.auto.tfvars` (exceptions in `.gitignore`), and the providers refuse any other account (`allowed_account_ids`). Every regional resource in `prod/` and `modules/pipeline/` takes `region` explicitly: with AWS provider 6 a resource keeps the region stored in its state, so changing only the provider region moves nothing and rewrites the IAM policies' region (which breaks the running stack). Any new regional resource or data source must take `region = var.region` / `var.aws_region` too. Changing `aws_region` replaces the stack in the new region; the procedure is in the runbook, "Move the stack to another AWS region". The state bucket region (`eu-central-1`) is fixed in every root's `backend` block. Vercel `AWS_REGION` is the app (avatar bucket) region; the app takes the SQS region from the queue URL.
- Local Terraform with an `aws login` profile: Terraform 1.14.6 cannot read `login_session`; use a profile with `credential_process = aws configure export-credentials --profile <source> --format process`. SSO profiles work as they are.
- `aws_scheduler_schedule` has no `tags` argument, so the sweep schedule is untagged; its role and DLQ carry the required tags. Scheduler writes to its DLQ with the execution role, so that role must be allowed `sqs:SendMessage` on the DLQ.
- `prod/` reaches AWS through CI (plan on the PR, apply on `main`); `shared/` holds the CI roles (`shared/ci-roles.tf`) and is applied by hand. A new resource type in `prod/` needs a matching statement in `ci-roles.tf`, applied first, or the CI apply fails with `AccessDenied`. CI never prints the full plan: the repo is public.
- Agents never run `terraform apply`, `aws ssm put-parameter` or any AWS mutation here; validate with `terraform fmt -check -recursive`, `terraform init -backend=false` and `terraform validate`. Apply, SSM values, Vercel and GitHub settings are owner steps in the runbook.
- GitHub variable contract for `deploy.yml`: `AWS_LAMBDA_DEPLOY_ROLE_ARN`, `AWS_REGION` (CLI session default only; the Lambda deploy reads the stack region from `prod/production.auto.tfvars`), `STEAM_SYNC_GATHER_FUNCTION`, `STEAM_SYNC_ENRICH_FUNCTION`, `STEAM_SYNC_ACHIEVEMENTS_FUNCTION`, `YEAR_REVIEW_CLOSE_FUNCTION` (repo variables; the deploy job uses `environment: production`).

**State bootstrap.** The S3 state bucket (versioned, encrypted, private, TLS-only; suggested name `savepoint-tfstate-<account-id>`) is created once by hand with the AWS CLI, because Terraform cannot create the bucket that holds its own state. Locking uses `use_lockfile = true` (a `.tflock` object), no DynamoDB table. Commands and checks: runbook, step 1. Never delete the bucket while the stack exists.

**Secret rotation checklist** (full table in the runbook):
- No long-lived AWS keys exist; GitHub and Vercel use OIDC. Only the 4 Lambda secrets and the database password rotate.
- `STEAM_API_KEY`, `IGDB_CLIENT_ID`/`IGDB_CLIENT_SECRET`: SSM (`put-parameter --overwrite`), Vercel env, local `.env`.
- Neon password: Neon console, then SSM `POSTGRES_PRISMA_URL`, Vercel `POSTGRES_PRISMA_URL`/`POSTGRES_URL_NON_POOLING`, GitHub `production` secrets of the same names, local `.env`.
- After any SSM change, recycle the Lambdas (rerun the Deploy workflow), run one sync, check both DLQs are empty.

## State Backend
`envs/dev`: S3 backend, key `envs/dev/terraform.tfstate` in the same state bucket as storefront-sync (`terraform init -backend-config=bucket=savepoint-tfstate-<account-id> -backend-config=region=eu-central-1`). Its state was rebuilt on 2026-12-17 by `import {}` blocks (`envs/dev/imports.tf`) after the original local state was lost. The inputs are committed in `envs/dev/production.auto.tfvars` (an exception in `.gitignore`), recovered from the live resources: change Cognito URLs or S3 CORS there, in a PR, not in the consoles.

`envs/prod`: no backend and no state. Do not plan or apply it against the live account.

**Guards on the live pool and client** (`envs/modules/cognito/`): `deletion_protection = "ACTIVE"`; `ignore_changes = [generate_secret]` on the client, because Cognito never reports it and an imported client would otherwise be replaced (new ID and secret, broken sign-in); `ignore_changes` on the Google `client_secret`, which is sent only when the provider is created, so plans and CI never need it (rotate it in the Cognito console). `envs/dev` requires `google_client_id`, since without it the plan would delete the Google provider. The CI apply role can update the pool, client, Google provider, domain and bucket configuration but never create or delete them, and cannot touch users or objects.

## App Env Mapping (Outputs → .env.local)
```
cognito_user_pool_client_id     → AUTH_COGNITO_ID
cognito_user_pool_client_secret → AUTH_COGNITO_SECRET
cognito_issuer                  → AUTH_COGNITO_ISSUER
s3_bucket_name                  → S3_BUCKET_NAME
```

## Gotchas & Conventions

**S3 bucket naming** defaults to `{project}-{env}-{account_id}-{region}` to avoid global collisions. Override with `s3_bucket_name` in tfvars. Pin it to the existing bucket name (`terraform output s3_bucket_name`) so a `project_name` change can never replace the bucket; empty keeps the derived name, so pinning the current value is a no-op in plan.

**`domain_prefix` must be globally unique per AWS region** for Cognito Hosted UI. Once set in prod, do not change it — Cognito domain reassignment causes client downtime.

**Never change `project_name` or `domain_prefix`.** Both are ForceNew: the user pool/bucket/pool domain would be replaced (avatars orphaned, auth outage). The product rename does not touch them.

**`prevent_destroy = true`** is set on the Cognito user pool, the user pool domain and the S3 bucket (in `envs/modules/`), for dev and prod alike. Any plan that would destroy or replace them fails instead of proceeding. A deliberate `terraform destroy` of an env requires removing the flag first.

**Address cutover** (spec 027 §2.9): set `app_url` to the new origin and list the old one in `additional_callback_urls` (applied to Cognito callback `<origin>/api/auth/callback/cognito` and logout `<origin>`; same variable in dev and prod) and in `s3_additional_allowed_origins`. All in-place updates; client ID and secret are unchanged. For `envs/dev` this is a PR editing `production.auto.tfvars`. Drop the old origin from S3 CORS after the transition window.

**`enable_cognito_native = false`** means only federated IdPs (Google) are shown on the Hosted UI. Setting to `true` adds email/password login.

**Lock files must carry hashes for every platform.** CI (`pr-checks-infra.yml`) runs `terraform init -lockfile=readonly` on Linux, so a `.terraform.lock.hcl` written only on a Mac fails there. After adding or upgrading a provider, run in that root: `terraform providers lock -platform=linux_amd64 -platform=linux_arm64 -platform=darwin_amd64 -platform=darwin_arm64`.

**No `provider default_tags`** — each module manages its own tag merging via a `local.default_tags` + `local.tags` pattern. New modules must follow this same pattern.

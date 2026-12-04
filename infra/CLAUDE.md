# SavePoint Infrastructure

Terraform IaC for SavePoint (AWS). `envs/` manages auth (Cognito) and storage (S3); no remote backend there, state is local per env. `stacks/storefront-sync/` is a separate, isolated stack (background Steam sync) with an S3 backend. Owner runbook for that stack: [`docs/storefront-sync-runbook.md`](./docs/storefront-sync-runbook.md).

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

CI: `.github/workflows/pr-checks-infra.yml` runs `terraform fmt -check -recursive`, `init -backend=false`, `validate` and `tflint` on all four roots (`envs/dev`, `envs/prod`, `stacks/storefront-sync/shared`, `stacks/storefront-sync/prod`) for PRs touching `infra/**`; no credentials, never plans or applies.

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
| `prod/` | Gather and enrich SQS queues plus DLQs, two Lambdas (stub code, real code shipped by `deploy-lambdas` in `deploy.yml`), event source mappings, 4 SSM SecureString secrets under `/savepoint/prod/storefront-sync/`, roles `savepoint-prod-vercel-sqs-send` and `savepoint-prod-github-lambda-deploy` |
| `modules/pipeline/` | The queues, Lambdas, IAM and SSM shared by `prod/` |

- Pins are exact: Terraform `= 1.14.6`, AWS provider `= 6.73.0`, archive `= 2.8.1`.
- Commands run from `stacks/storefront-sync/shared/` then `prod/`: `terraform init -backend-config=backend.hcl`, `terraform plan -out=plan.tfplan`, apply the saved plan. `backend.hcl` and `terraform.tfvars` are gitignored; copy from the `.example` files.
- Owner bootstrap wizard (runbook steps 1-7, resumable, `--dry-run`): `infra/scripts/storefront-sync-bootstrap.sh`; saves non-secret answers to the gitignored `stacks/storefront-sync/.bootstrap.env`.
- Region: keep `prod/` in the same region as the database (Neon). Moving it is `terraform destroy` in the old region, then apply in the new one (provider region change alone orphans resources and collides on global IAM names); procedure in the runbook, "Move the stack to another AWS region". The wizard keeps `STACK_REGION` (queues, Lambdas, SSM) separate from `AWS_REGION` (state bucket, Vercel app region).
- Account guard: both roots require `aws_account_id` (12 digits, in `terraform.tfvars`) and set `allowed_account_ids` on the AWS provider, so a wrong `AWS_PROFILE` fails at plan time; the wizard persists `CONFIRMED_ACCOUNT_ID` after the preflight gate and dies on a mismatch in later runs. Use `AWS_PROFILE=savepoint-prod`.
- Credentials for Terraform: SSO profiles (`sso_session`) work as they are. Profiles using `aws login` (`login_session`) are not read by Terraform 1.14.6, and `export-credentials --format env` snapshots expire mid-apply (`ExpiredToken`); for those, use a `credential_process = aws configure export-credentials --profile <source> --format process` profile; the wizard detects the case and prints the block (runbook: "Using `aws login` or SSO"). Run `vercel link` only in a temp dir — it pulls env vars into `.env.local` and edits `.gitignore` in its cwd.
- Agents never run `terraform apply`, `aws ssm put-parameter` or any AWS mutation here; validate with `terraform fmt -check -recursive`, `terraform init -backend=false` and `terraform validate`. Apply, SSM values, Vercel and GitHub settings are owner steps in the runbook.
- GitHub variable contract for `deploy.yml`: `AWS_LAMBDA_DEPLOY_ROLE_ARN`, `AWS_REGION`, `STEAM_SYNC_GATHER_FUNCTION`, `STEAM_SYNC_ENRICH_FUNCTION` (repo variables; the deploy job uses `environment: production`).

**State bootstrap.** The S3 state bucket (versioned, encrypted, private, TLS-only; suggested name `savepoint-tfstate-<account-id>`) is created once by hand with the AWS CLI, because Terraform cannot create the bucket that holds its own state. Locking uses `use_lockfile = true` (a `.tflock` object), no DynamoDB table. Commands and checks: runbook, step 1. Never delete the bucket while the stack exists.

**Secret rotation checklist** (full table in the runbook):
- No long-lived AWS keys exist; GitHub and Vercel use OIDC. Only the 4 Lambda secrets and the database password rotate.
- `STEAM_API_KEY`, `IGDB_CLIENT_ID`/`IGDB_CLIENT_SECRET`: SSM (`put-parameter --overwrite`), Vercel env, local `.env`.
- Neon password: Neon console, then SSM `POSTGRES_PRISMA_URL`, Vercel `POSTGRES_PRISMA_URL`/`POSTGRES_URL_NON_POOLING`, GitHub `production` secrets of the same names, local `.env`.
- After any SSM change, recycle the Lambdas (rerun the Deploy workflow), run one sync, check both DLQs are empty.

## State Backend
`envs/*`: no remote backend. State files are local (`.terraform/` + `terraform.tfstate`) inside each env directory. Do not run `terraform apply` from two machines simultaneously.

**No state in this checkout (found 2026-11-06).** Neither `envs/dev` nor `envs/prod` has a `terraform.tfstate`, and the owner changes the live Cognito client URLs, S3 CORS and Google OAuth client by hand in the consoles. A `plan` here would propose creating a new pool and bucket. Do not `plan`/`apply` against the live account until the state is found or the resources are imported (`terraform import`); make address/origin changes in the consoles (see `docs/cutover-rollback.md` § Spec 027 phase 2).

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

**Address cutover** (spec 027 §2.9): set `app_url` to the new origin and list the old one in `additional_callback_urls` (applied to Cognito callback `<origin>/api/auth/callback/cognito` and logout `<origin>`; same variable in dev and prod) and in `s3_additional_allowed_origins`. All in-place updates; client ID and secret are unchanged. Apply dev first, then prod. Drop the old origin from S3 CORS after the transition window.

**`enable_cognito_native = false`** means only federated IdPs (Google) are shown on the Hosted UI. Setting to `true` adds email/password login.

**Lock files must carry hashes for every platform.** CI (`pr-checks-infra.yml`) runs `terraform init -lockfile=readonly` on Linux, so a `.terraform.lock.hcl` written only on a Mac fails there. After adding or upgrading a provider, run in that root: `terraform providers lock -platform=linux_amd64 -platform=linux_arm64 -platform=darwin_amd64 -platform=darwin_arm64`.

**No `provider default_tags`** — each module manages its own tag merging via a `local.default_tags` + `local.tags` pattern. New modules must follow this same pattern.

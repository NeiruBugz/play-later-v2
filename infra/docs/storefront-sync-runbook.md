# Storefront sync: owner runbook

Owner-only steps for the background Steam sync (spec 030): AWS stack, Vercel and GitHub wiring, smoke tests, rollback. Nothing here is run by an agent. Every step ends with a check; do not continue until the check passes.

Prefer the guided wizard: `infra/scripts/storefront-sync-bootstrap.sh` (steps 1-7 below, with checks, resume via `--from-step N`, and `--dry-run` to preview every command). This runbook stays the reference for what each step does.

Stack code: `infra/stacks/storefront-sync/` (`shared/`, `prod/`, `modules/pipeline/`). Spec: `context/spec/030-background-storefront-import/`.

## Contents

- [TL;DR (RU)](#tldr-ru)
- [What gets built](#what-gets-built)
- [How GitHub and AWS get linked (OIDC)](#how-github-and-aws-get-linked-oidc)
- [Before you start](#before-you-start)
- [Step 1: bootstrap the S3 state bucket](#step-1-bootstrap-the-s3-state-bucket)
- [Step 2: check for an existing GitHub OIDC provider](#step-2-check-for-an-existing-github-oidc-provider)
- [Step 3: apply shared/, then prod/](#step-3-apply-shared-then-prod)
- [Step 4: put the SSM secret values](#step-4-put-the-ssm-secret-values)
- [Step 5: switch Vercel OIDC to Team issuer mode](#step-5-switch-vercel-oidc-to-team-issuer-mode)
- [Step 6: set the Vercel env vars](#step-6-set-the-vercel-env-vars)
- [Step 7: link GitHub to AWS (environment and variables)](#step-7-link-github-to-aws-environment-and-variables)
- [Step 8: smoke-test OIDC](#step-8-smoke-test-oidc)
- [Step 9: roll back](#step-9-roll-back)
- [Adding the achievements worker (spec 033, slice 10)](#adding-the-achievements-worker-spec-033-slice-10)
- [Adding the year-review close worker (spec 033, slice 8)](#adding-the-year-review-close-worker-spec-033-slice-8)
- [Adding the year-review sweep schedule (spec 033, slice 8)](#adding-the-year-review-sweep-schedule-spec-033-slice-8)
- [Terraform in CI](#terraform-in-ci)
- [Move the stack to another AWS region](#move-the-stack-to-another-aws-region)
- [Secret rotation checklist](#secret-rotation-checklist)
- [Troubleshooting](#troubleshooting)

## TL;DR (RU)

- Порядок: 1) бакет под state руками (один раз), 2) проверить, нет ли уже GitHub OIDC provider в аккаунте (если есть, `terraform import`), 3) `apply` в `shared/`, потом в `prod/`, 4) положить 4 секрета в SSM, 5) в Vercel переключить OIDC issuer в Team mode, 6) выставить 4 env-переменные в Vercel, 7) создать/проверить environment `production` в GitHub и 4 repo variables, 8) smoke-тест OIDC, 9) знать, как откатиться.
- Связка GitHub и AWS без ключей: в AWS создаётся OIDC provider `token.actions.githubusercontent.com` и роль `savepoint-prod-github-lambda-deploy`, которая доверяет только `repo:NeiruBugz/play-later-v2:environment:production`. Workflow получает короткоживущий токен от GitHub и меняет его на временные AWS-креды. Долгоживущих AWS-ключей в GitHub нет. Подробно: [раздел про OIDC](#how-github-and-aws-get-linked-oidc) и [шаг 7](#step-7-link-github-to-aws-environment-and-variables).
- Переменные GitHub (контракт для `deploy.yml`, Slice 9): `AWS_LAMBDA_DEPLOY_ROLE_ARN`, `AWS_REGION`, `STEAM_SYNC_GATHER_FUNCTION`, `STEAM_SYNC_ENRICH_FUNCTION`, `STEAM_SYNC_ACHIEVEMENTS_FUNCTION` (добавлена в spec 033, slice 10; см. [Adding the achievements worker](#adding-the-achievements-worker-spec-033-slice-10)), `YEAR_REVIEW_CLOSE_FUNCTION` (spec 033, slice 8; см. [Adding the year-review close worker](#adding-the-year-review-close-worker-spec-033-slice-8)). Ставь их как repo variables (не только в environment), иначе job-level `if:` их не увидит.
- Переменные Vercel (только Production): `STOREFRONT_SYNC_QUEUE=sqs`, `STEAM_SYNC_GATHER_QUEUE_URL`, `AWS_SYNC_ROLE_ARN`, `AWS_REGION`.
- Ничего из `terraform apply`, `put-parameter`, переменных Vercel/GitHub агент не делает, это твои шаги. Старые `infra/envs/*` не трогаем: у них локальный state (и в этом чекауте его нет), стек sync живёт отдельно, state в S3.
- Откат: [шаг 9](#step-9-roll-back). Быстрый откат без удаления инфры: `STOREFRONT_SYNC_QUEUE` убрать в Vercel, выключить event source mappings, очистить очереди.

## What gets built

| Piece | Where | Name |
|---|---|---|
| State bucket (by hand, step 1) | S3 | `savepoint-tfstate-<account-id>` (suggested) |
| Vercel OIDC provider | IAM, `shared/` | `https://oidc.vercel.com/<team-slug>` |
| GitHub OIDC provider | IAM, `shared/` | `https://token.actions.githubusercontent.com` |
| Gather, enrich, achievements and year-review-close queues plus DLQs | SQS, `prod/` | `savepoint-prod-storefront-gather`, `savepoint-prod-storefront-enrich`, `savepoint-prod-storefront-achievements`, `savepoint-prod-storefront-year-review-close` (+ `-dlq`) |
| Gather, enrich, achievements and year-review-close Lambdas | Lambda, `prod/` | `savepoint-prod-storefront-gather`, `savepoint-prod-storefront-enrich`, `savepoint-prod-storefront-achievements`, `savepoint-prod-storefront-year-review-close` (stub code until `deploy-lambdas` ships real code) |
| Lambda secrets | SSM SecureString, `prod/` | `/savepoint/prod/storefront-sync/{POSTGRES_PRISMA_URL,IGDB_CLIENT_ID,IGDB_CLIENT_SECRET,STEAM_API_KEY}` |
| Year-review sweep schedule | EventBridge Scheduler, `prod/` | `savepoint-prod-year-review-sweep` (`cron(0 14 1-3 1 ? *)` UTC, default schedule group) |
| Sweep schedule DLQ | SQS, `prod/` | `savepoint-prod-storefront-year-review-sweep-schedule-dlq` |
| Scheduler execution role | IAM, `prod/` | `savepoint-prod-year-review-sweep-scheduler` (`sqs:SendMessage` on the close queue and the schedule DLQ only) |
| Vercel runtime role | IAM, `prod/` | `savepoint-prod-vercel-sqs-send` (`sqs:SendMessage` on the gather queue only) |
| GitHub deploy role | IAM, `prod/` | `savepoint-prod-github-lambda-deploy` (`lambda:UpdateFunctionCode`, `GetFunction`, `GetFunctionConfiguration` on the four functions only) |

Terraform is pinned: Terraform `= 1.14.6`, AWS provider `= 6.73.0`, archive `= 2.8.1`. State is in S3 with `use_lockfile = true` (no DynamoDB table).

The legacy roots `infra/envs/dev` and `infra/envs/prod` (Cognito + S3) are not part of this stack and are never touched here. They have local state, and no `terraform.tfstate` exists in this checkout (see `infra/CLAUDE.md`), so a `plan` there would propose creating a duplicate pool and bucket. Do not run Terraform in them as part of this runbook.

## How GitHub and AWS get linked (OIDC)

OIDC means GitHub proves "this job runs in repo X, environment Y" with a short-lived signed token, and AWS exchanges that token for temporary credentials of a role whose trust policy accepts exactly that claim. No AWS access keys are stored in GitHub, so there is nothing to leak or rotate.

The link has three parts, all created by this stack, plus two settings you make in GitHub:

1. AWS knows GitHub as a trusted token issuer: the IAM OIDC provider `token.actions.githubusercontent.com` (`shared/oidc.tf`).
2. AWS has a role that trusts only this repo's `production` environment: `savepoint-prod-github-lambda-deploy`, trust condition `sub = repo:NeiruBugz/play-later-v2:environment:production`, `aud = sts.amazonaws.com` (`prod/iam.tf`). Its permissions are limited to updating the four Lambda functions.
3. GitHub knows which role to assume: the repo variable `AWS_LAMBDA_DEPLOY_ROLE_ARN` (step 7), used by `aws-actions/configure-aws-credentials` in a job that has `permissions: id-token: write` and `environment: production`.

The same shape links Vercel and AWS: provider `https://oidc.vercel.com/<team-slug>` and role `savepoint-prod-vercel-sqs-send`, trust `sub = owner:<team-slug>:project:<project-name>:environment:production` (steps 5 and 6). Vercel reference: <https://vercel.com/docs/oidc/aws>.

Consequences worth knowing:

- Only jobs that declare `environment: production` can assume the deploy role. A PR workflow or a job without that environment is denied. That is intended.
- Only the Vercel Production environment can assume the SQS role. Preview deployments cannot send sync messages. That is intended (spec 030, owner decision).
- Renaming the GitHub repo, the `production` environment, the Vercel project or the Vercel team breaks the trust policies. Update `variables.tf` values and re-apply `prod/` in the same change.

## Before you start

Tools: AWS CLI v2, Terraform `1.14.6` exactly (`tfenv install 1.14.6 && tfenv use 1.14.6`, or any installer that gives that version), `gh` (authenticated with admin rights on the repo), Vercel CLI (`npm i -g vercel`, then `vercel login`), `jq`.

Three regions, which may differ: the state bucket is in `eu-central-1` (fixed in each root's `backend` block); the stack region is `aws_region` in the committed `prod/production.auto.tfvars` (keep it next to the database); Vercel's `AWS_REGION` is the app region (the S3 avatar bucket). The app takes the SQS region from the queue URL, so it does not need to match the stack.

```bash
export AWS_PROFILE=your-admin-profile            # an admin profile for the account
export AWS_REGION=eu-central-1                   # state bucket region
export ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
export STATE_BUCKET="savepoint-tfstate-${ACCOUNT_ID}"
export GH_REPO=NeiruBugz/play-later-v2
echo "account=$ACCOUNT_ID region=$AWS_REGION bucket=$STATE_BUCKET"
```

Check: the account ID printed is the account you intend to deploy to. Terraform version check:

```bash
terraform version | head -1   # expect: Terraform v1.14.6
```

You also need two Vercel facts. Collect them now, they go into `terraform.tfvars` in step 3:

- Team slug. Dashboard: Team Settings, General, "Team URL" (the part after `vercel.com/`); it is also the first path segment in any dashboard URL. CLI: `vercel teams ls` (column "Slug"/ID).
- Project name. Dashboard: Project Settings, General, "Project Name". CLI: `vercel project ls`. The name, not the project ID, goes into the trust policy.

```bash
export VERCEL_TEAM_SLUG=your-vercel-team-slug
export VERCEL_PROJECT_NAME=your-vercel-project-name
```

## Step 1: bootstrap the S3 state bucket

Terraform cannot create the bucket that stores its own state, so this is done once with the CLI. The bucket is versioned (state history), encrypted, private and TLS-only. The stack's locking uses a `.tflock` object in the same bucket, so no DynamoDB table is needed.

```bash
aws s3api create-bucket --bucket "$STATE_BUCKET" --region "$AWS_REGION" \
  --create-bucket-configuration LocationConstraint="$AWS_REGION"
# us-east-1 only: drop the --create-bucket-configuration line

aws s3api put-bucket-versioning --bucket "$STATE_BUCKET" \
  --versioning-configuration Status=Enabled

aws s3api put-bucket-encryption --bucket "$STATE_BUCKET" \
  --server-side-encryption-configuration \
  '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"},"BucketKeyEnabled":true}]}'

aws s3api put-public-access-block --bucket "$STATE_BUCKET" \
  --public-access-block-configuration \
  BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true

aws s3api put-bucket-policy --bucket "$STATE_BUCKET" --policy "{
  \"Version\": \"2012-10-17\",
  \"Statement\": [{
    \"Sid\": \"DenyInsecureTransport\",
    \"Effect\": \"Deny\",
    \"Principal\": \"*\",
    \"Action\": \"s3:*\",
    \"Resource\": [\"arn:aws:s3:::${STATE_BUCKET}\", \"arn:aws:s3:::${STATE_BUCKET}/*\"],
    \"Condition\": {\"Bool\": {\"aws:SecureTransport\": \"false\"}}
  }]
}"
```

Check:

```bash
aws s3api get-bucket-versioning --bucket "$STATE_BUCKET" --query Status --output text        # Enabled
aws s3api get-bucket-encryption --bucket "$STATE_BUCKET" \
  --query 'ServerSideEncryptionConfiguration.Rules[0].ApplyServerSideEncryptionByDefault.SSEAlgorithm' --output text   # AES256
aws s3api get-public-access-block --bucket "$STATE_BUCKET" \
  --query 'PublicAccessBlockConfiguration' --output json                                     # all four true
```

Create the (gitignored) backend config for both roots:

```bash
cd infra/stacks/storefront-sync
for root in shared prod; do
  printf 'bucket = "%s"\n' "$STATE_BUCKET" > "$root/backend.hcl"
done
cat prod/backend.hcl
```

Check: `prod/backend.hcl` shows your real bucket. `backend.hcl` is in the stack's `.gitignore`; never commit it. Keep the bucket: deleting it loses the state of this stack.

## Step 2: check for an existing GitHub OIDC provider

An AWS account can hold only one IAM OIDC provider per URL. If any other project in this account already uses GitHub Actions OIDC, creating it again fails with `EntityAlreadyExists`.

```bash
aws iam list-open-id-connect-providers --query 'OpenIDConnectProviderList[].Arn' --output text \
  | tr '\t' '\n' | rg 'token.actions.githubusercontent.com|oidc.vercel.com' || echo "none found"
```

Check, then branch:

- Output is `none found`: nothing to do, continue to step 3.
- `.../oidc-provider/token.actions.githubusercontent.com` is listed: import it after `terraform init` in step 3 (see "Import branch" there).
- `.../oidc-provider/oidc.vercel.com/<your-team-slug>` is listed (unlikely, a previous attempt): import it the same way into `aws_iam_openid_connect_provider.vercel`. A plain `.../oidc-provider/oidc.vercel.com` (Global issuer) is a different provider and does not conflict.

## Step 3: apply shared/, then prod/

Order matters: `prod/` looks both OIDC providers up by URL, so `shared/` must exist first. Follow the repo's apply workflow: `plan -out`, read the plan, then apply the saved plan. Expect these counts as a sanity check.

```bash
cd infra/stacks/storefront-sync/shared
printf 'vercel_team_slug = "%s"\n' "$VERCEL_TEAM_SLUG" > terraform.tfvars
terraform init -backend-config=backend.hcl
```

Import branch, only if step 2 found an existing GitHub provider:

```bash
terraform import aws_iam_openid_connect_provider.github \
  "arn:aws:iam::${ACCOUNT_ID}:oidc-provider/token.actions.githubusercontent.com"
```

Then:

```bash
terraform plan -out=plan.tfplan
terraform show plan.tfplan | less
```

Check the plan before applying:

- Fresh account: `Plan: 2 to add, 0 to change, 0 to destroy` (Vercel and GitHub providers).
- After the import: 1 to add (Vercel provider) and at most an in-place update of the GitHub provider. If the plan would remove a `client_id_list` entry another project relies on, stop: that project would lose access. Keep the existing entries in `shared/oidc.tf` before applying.

```bash
terraform apply plan.tfplan
terraform output
```

Check: both outputs `vercel_oidc_provider_arn` and `github_oidc_provider_arn` print ARNs.

Now `prod/`:

```bash
cd ../prod
printf 'vercel_team_slug    = "%s"\nvercel_project_name = "%s"\n' \
  "$VERCEL_TEAM_SLUG" "$VERCEL_PROJECT_NAME" > terraform.tfvars
terraform init -backend-config=backend.hcl
terraform plan -out=plan.tfplan
terraform show plan.tfplan | less
```

Check the plan: only creates, no destroys (3 queues plus 3 DLQs, 3 Lambdas with roles, policies, log groups and event source mappings, 4 SSM parameters, 2 IAM roles with policies). Names must be the `savepoint-prod-*` names from the table above. Defaults you can leave alone: `github_repository = "NeiruBugz/play-later-v2"`, `max_receive_count = 3`.

```bash
terraform apply plan.tfplan
terraform output
```

Check:

```bash
terraform output -raw gather_queue_url
terraform output -raw vercel_sqs_role_arn
terraform output -raw github_lambda_deploy_role_arn
terraform output -raw gather_function_name   # savepoint-prod-storefront-gather
terraform output -raw enrich_function_name   # savepoint-prod-storefront-enrich
terraform output -raw achievements_function_name   # savepoint-prod-storefront-achievements
aws lambda get-function --function-name "$(terraform output -raw gather_function_name)" \
  --query 'Configuration.[FunctionName,Runtime,Architectures[0],State]' --output text
```

Expect `... nodejs22.x arm64 Active`. The functions run the committed stub until the first `deploy-lambdas` run (spec 030, Slice 9) ships real code. The SSM parameters hold a placeholder value until step 4.

## Step 4: put the SSM secret values

Terraform created the four parameters with a placeholder and `ignore_changes = [value]`, so real values are set out of band and never enter Terraform state or the repo. Read each value with a silent prompt so it stays out of shell history.

| Parameter (under `/savepoint/prod/storefront-sync/`) | Where the value comes from |
|---|---|
| `POSTGRES_PRISMA_URL` | Neon pooled connection string, same one Vercel uses as `POSTGRES_PRISMA_URL` |
| `IGDB_CLIENT_ID` | Twitch developer console application |
| `IGDB_CLIENT_SECRET` | Same Twitch application |
| `STEAM_API_KEY` | <https://steamcommunity.com/dev/apikey> |

```bash
cd infra/stacks/storefront-sync/prod
export SSM_PREFIX=$(terraform output -raw ssm_parameter_prefix)   # /savepoint/prod/storefront-sync

for name in POSTGRES_PRISMA_URL IGDB_CLIENT_ID IGDB_CLIENT_SECRET STEAM_API_KEY; do
  printf '%s: ' "$name"; read -rs value; echo
  aws ssm put-parameter --name "${SSM_PREFIX}/${name}" --type SecureString \
    --value "$value" --overwrite --query Version --output text
  unset value
done
```

`--overwrite` is required because Terraform already created each parameter. Each call prints the new version (2 on the first run).

Check: a version above 1 means the placeholder was replaced. The value is not printed.

```bash
for name in POSTGRES_PRISMA_URL IGDB_CLIENT_ID IGDB_CLIENT_SECRET STEAM_API_KEY; do
  printf '%s version=' "$name"
  aws ssm get-parameter --name "${SSM_PREFIX}/${name}" --with-decryption --query Parameter.Version --output text
done
```

Any `version=1` means that parameter still holds the placeholder.

## Step 5: switch Vercel OIDC to Team issuer mode

The IAM provider in `shared/` trusts `https://oidc.vercel.com/<team-slug>` (Team issuer). Vercel signs tokens with that issuer only when the project is in Team mode; in Global mode the issuer is plain `https://oidc.vercel.com` and AWS rejects the token with "No OpenIDConnect provider found".

Dashboard (the only supported place for the toggle):

1. Open `https://vercel.com/<team-slug>/<project-name>/settings/security`.
2. Find "Secure Backend Access with OIDC Federation" and enable it if it is off.
3. Set "Issuer mode" to Team (`https://oidc.vercel.com/<team-slug>`), not Global.
4. Save, then redeploy Production so new tokens use the Team issuer.

Docs: <https://vercel.com/docs/oidc/aws> (if the labels differ, the docs page is authoritative).

Switching the mode changes the issuer for this project everywhere. This repo has no other Vercel-to-AWS OIDC role (S3 uses static keys), so nothing else breaks. If you add one later, point it at the Team issuer too.

Check (after the redeploy, from your machine):

```bash
vercel link --yes                                          # once; run from the repo root, Root Directory = savepoint-tanstack/
vercel env pull .env.oidc-check --environment=development --yes
TOKEN=$(rg -r '$1' '^VERCEL_OIDC_TOKEN="?([^"]+)"?$' .env.oidc-check)
echo "$TOKEN" | cut -d. -f2 | tr '_-' '/+' | base64 -d 2>/dev/null | jq '{iss, aud, sub}'
rm -f .env.oidc-check
```

Expect `iss = https://oidc.vercel.com/<team-slug>` and `aud = https://vercel.com/<team-slug>`. `iss = https://oidc.vercel.com` means Global mode is still on. (The decode may print a trailing base64 padding warning; the JSON is still valid.)

## Step 6: set the Vercel env vars

Production environment only. Preview and Development must not get `STOREFRONT_SYNC_QUEUE=sqs`, so Preview shows sync as unavailable instead of failing against AWS.

| Variable | Value | Source |
|---|---|---|
| `STOREFRONT_SYNC_QUEUE` | `sqs` | literal |
| `STEAM_SYNC_GATHER_QUEUE_URL` | gather queue URL | `terraform output -raw gather_queue_url` |
| `AWS_SYNC_ROLE_ARN` | Vercel SQS role ARN | `terraform output -raw vercel_sqs_role_arn` |
| `AWS_REGION` | the app region (the S3 avatar bucket), not the stack region | keep the existing value |

```bash
cd infra/stacks/storefront-sync/prod
vercel env ls production | rg 'AWS_REGION|STOREFRONT_SYNC|STEAM_SYNC|AWS_SYNC'
```

If `AWS_REGION` already exists on Production, leave it as is. `vercel env add` fails on an existing name; replace it with `vercel env rm NAME production --yes` first.

```bash
cd ../../../..                                    # repo root, where `vercel link` ran
STACK=infra/stacks/storefront-sync/prod
printf '%s' sqs | vercel env add STOREFRONT_SYNC_QUEUE production
terraform -chdir="$STACK" output -raw gather_queue_url     | vercel env add STEAM_SYNC_GATHER_QUEUE_URL production
terraform -chdir="$STACK" output -raw vercel_sqs_role_arn  | vercel env add AWS_SYNC_ROLE_ARN production
# only if AWS_REGION is not set on Production yet:
printf '%s' eu-central-1                                    | vercel env add AWS_REGION production   # the avatar bucket's region
```

Then redeploy Production (dashboard: Deployments, latest, Redeploy; or `vercel deploy --prod`). Environment variables apply only to new deployments.

Check: `vercel env ls production` lists all four names. Do not paste values into chat or PRs; the queue URL and role ARN are not secret but there is no reason to spread them.

The app reads these through `savepoint-tanstack/env.ts` (added by spec 030, Slices 3 and 6). If a variable named here is missing from `env.ts`, the app is out of date with this runbook; do not deploy until it matches.

## Step 7: link GitHub to AWS (environment and variables)

Goal: the `deploy-lambdas` job in `.github/workflows/deploy.yml` can assume `savepoint-prod-github-lambda-deploy` with no stored keys.

Part A, the environment. The `production` environment must exist, with exactly that name (the AWS trust policy matches `environment:production`). The existing `migrate` job already uses it, so it most likely exists:

```bash
gh api "repos/${GH_REPO}/environments/production" --jq '.name' || echo "missing"
```

If it prints `missing`, create it (do not run this when it exists; an empty PUT can overwrite protection rules):

```bash
gh api -X PUT "repos/${GH_REPO}/environments/production"
```

Console equivalent: GitHub repo, Settings, Environments, New environment, name `production`. Optional hardening in the same screen: "Deployment branches and tags" limited to `main`, so only `main` can assume the AWS role.

Part B, the variables. Set the six variables. They are repository variables, not environment variables, on purpose: a job-level `if:` cannot read environment-scoped variables, and `deploy-lambdas` skips cleanly when `vars.AWS_LAMBDA_DEPLOY_ROLE_ARN` is unset. They are not secret (an ARN and names). This is the contract the `deploy-lambdas` job (Slice 9) uses:

| Variable | Value | Source |
|---|---|---|
| `AWS_LAMBDA_DEPLOY_ROLE_ARN` | deploy role ARN | `terraform output -raw github_lambda_deploy_role_arn` |
| `AWS_REGION` | stack region at setup; CI uses it only as the AWS CLI session default (the Lambda deploy reads the region from `prod/production.auto.tfvars`) | `terraform output -raw aws_region` |
| `STEAM_SYNC_GATHER_FUNCTION` | `savepoint-prod-storefront-gather` | `terraform output -raw gather_function_name` |
| `STEAM_SYNC_ENRICH_FUNCTION` | `savepoint-prod-storefront-enrich` | `terraform output -raw enrich_function_name` |
| `STEAM_SYNC_ACHIEVEMENTS_FUNCTION` | `savepoint-prod-storefront-achievements` | `terraform output -raw achievements_function_name` |
| `YEAR_REVIEW_CLOSE_FUNCTION` | `savepoint-prod-storefront-year-review-close` | `terraform output -raw year_review_close_function_name` |

```bash
STACK=infra/stacks/storefront-sync/prod
gh variable set AWS_LAMBDA_DEPLOY_ROLE_ARN --repo "$GH_REPO" --body "$(terraform -chdir=$STACK output -raw github_lambda_deploy_role_arn)"
gh variable set AWS_REGION                 --repo "$GH_REPO" --body "$(terraform -chdir=$STACK output -raw aws_region)"
gh variable set STEAM_SYNC_GATHER_FUNCTION --repo "$GH_REPO" --body "$(terraform -chdir=$STACK output -raw gather_function_name)"
gh variable set STEAM_SYNC_ENRICH_FUNCTION --repo "$GH_REPO" --body "$(terraform -chdir=$STACK output -raw enrich_function_name)"
gh variable set STEAM_SYNC_ACHIEVEMENTS_FUNCTION --repo "$GH_REPO" --body "$(terraform -chdir=$STACK output -raw achievements_function_name)"
gh variable set YEAR_REVIEW_CLOSE_FUNCTION --repo "$GH_REPO" --body "$(terraform -chdir=$STACK output -raw year_review_close_function_name)"
```

Check:

```bash
gh variable list --repo "$GH_REPO"
```

Expect the six names with the values from the table. No AWS secret (`AWS_ACCESS_KEY_ID` and the like) is needed or should be added: the role is assumed through OIDC.

How the workflow uses it (for reference): the `deploy-lambdas` job (runs on `main` only, after `migrate` and, when infra changed, after a successful `apply-infra`) declares `environment: production` and `permissions: { id-token: write, contents: read }`, then builds and smoke-checks the four Lambda bundles (`pnpm build:lambdas`, `pnpm smoke:lambdas`), then `aws-actions/configure-aws-credentials` with `role-to-assume: ${{ vars.AWS_LAMBDA_DEPLOY_ROLE_ARN }}` and the `aws_region` from `prod/production.auto.tfvars`, then `aws lambda update-function-code` on `vars.STEAM_SYNC_GATHER_FUNCTION`, `vars.STEAM_SYNC_ENRICH_FUNCTION` `vars.STEAM_SYNC_ACHIEVEMENTS_FUNCTION` and `vars.YEAR_REVIEW_CLOSE_FUNCTION`. If you only set the variables as environment-scoped (`--env production`), the steps still work but the job-level skip condition does not.

## Step 8: smoke-test OIDC

Two links, two tests. Both are cheap and change nothing.

### Vercel to AWS

The trust policy accepts only `sub = owner:<team>:project:<project>:environment:production`. A token pulled to your machine (or issued to a Preview deployment) carries `environment:development` or `environment:preview`, so it must be denied. The error type tells you which part of the setup is right:

```bash
cd infra/stacks/storefront-sync/prod
ROLE_ARN=$(terraform output -raw vercel_sqs_role_arn)
cd ../../../..
vercel env pull .env.oidc-check --environment=development --yes
TOKEN=$(rg -r '$1' '^VERCEL_OIDC_TOKEN="?([^"]+)"?$' .env.oidc-check); rm -f .env.oidc-check
aws sts assume-role-with-web-identity --role-arn "$ROLE_ARN" --role-session-name oidc-smoke \
  --web-identity-token "$TOKEN" --query 'Credentials.AccessKeyId' --output text
```

| Result | Meaning |
|---|---|
| `AccessDenied ... Not authorized to perform sts:AssumeRoleWithWebIdentity` | Expected for a non-production token. Provider, issuer and audience are correct; only the `sub` is rejected, which proves the production-only scoping. |
| `InvalidIdentityToken: No OpenIDConnect provider found in your account for https://oidc.vercel.com...` | Issuer mode still Global (step 5) or the provider in `shared/` was not applied. |
| `InvalidIdentityToken: Incorrect token audience` | `vercel_team_slug` in `shared/` or `prod/` does not match the real team slug. |
| Credentials returned | The trust policy is too broad. Stop and review `prod/iam.tf`. |

The positive test needs a Production runtime. After the Production redeploy of step 6, trigger one sync in the app (spec 030 owner rollout) and confirm the assume succeeded in CloudTrail and the message reached the queue:

```bash
aws cloudtrail lookup-events --region "$AWS_REGION" \
  --lookup-attributes AttributeKey=EventName,AttributeValue=AssumeRoleWithWebIdentity \
  --max-results 5 \
  --query 'Events[].{time:EventTime,user:Username,event:CloudTrailEvent}' --output json \
  | jq -r '.[] | [.time, (.event | fromjson | .requestParameters.roleArn, (.errorCode // "ok"))] | @tsv'
```

Expect a recent row for `savepoint-prod-vercel-sqs-send` with `ok`. CloudTrail can lag a few minutes. In the app, the sync moves out of "Queued"; in AWS, the gather Lambda log group `/aws/lambda/savepoint-prod-storefront-gather` shows an invocation (the stub logs until real code ships).

### GitHub to AWS

Use a throwaway workflow on a throwaway branch (the real `deploy-lambdas` job is the permanent version of this check; use this to verify the link before relying on it). Do not merge this file.

```bash
git switch -c chore/oidc-smoke
mkdir -p .github/workflows
cat > .github/workflows/oidc-smoke.yml <<'YAML'
name: OIDC smoke
on:
  push:
    branches: [chore/oidc-smoke]
jobs:
  with-environment:
    runs-on: ubuntu-latest
    environment: production
    permissions:
      id-token: write
      contents: read
    steps:
      - uses: aws-actions/configure-aws-credentials@v4
        with:
          role-to-assume: ${{ vars.AWS_LAMBDA_DEPLOY_ROLE_ARN }}
          aws-region: ${{ vars.AWS_REGION }}
      - run: aws sts get-caller-identity
      - run: aws lambda get-function --function-name "${{ vars.STEAM_SYNC_GATHER_FUNCTION }}" --query 'Configuration.FunctionName'
  without-environment:
    runs-on: ubuntu-latest
    continue-on-error: true
    permissions:
      id-token: write
      contents: read
    steps:
      - uses: aws-actions/configure-aws-credentials@v4
        with:
          role-to-assume: ${{ vars.AWS_LAMBDA_DEPLOY_ROLE_ARN }}
          aws-region: ${{ vars.AWS_REGION }}
YAML
git add .github/workflows/oidc-smoke.yml && git commit -m "chore: temporary oidc smoke workflow" && git push -u origin chore/oidc-smoke
gh run watch --repo "$GH_REPO" $(gh run list --repo "$GH_REPO" --workflow oidc-smoke.yml --limit 1 --json databaseId --jq '.[0].databaseId')
```

(The `@v4` tag is acceptable for this throwaway file only; the real workflow pins the action.)

Check:

- `with-environment` succeeds and `aws sts get-caller-identity` prints `"Arn": "arn:aws:sts::<account-id>:assumed-role/savepoint-prod-github-lambda-deploy/GitHubActions"`, and the `get-function` call prints the gather function name.
- `without-environment` fails with `Not authorized to perform sts:AssumeRoleWithWebIdentity`. That is the proof that only the `production` environment can deploy.
- If `with-environment` waits on approval, or is rejected by the environment's branch rule, adjust the environment's protection for `chore/oidc-smoke` for the test (or approve it).

Clean up:

```bash
git switch -
git push origin --delete chore/oidc-smoke && git branch -D chore/oidc-smoke
```

## Step 9: roll back

Pick the smallest rollback that fixes the problem. Each level leaves the previous ones intact.

### Level 1: stop new syncs, keep infra

Remove the Production queue switch so the app stops sending messages, then redeploy Production:

```bash
vercel env rm STOREFRONT_SYNC_QUEUE production --yes
vercel env rm STEAM_SYNC_GATHER_QUEUE_URL production --yes
vercel deploy --prod
```

The app then behaves like Preview: sync is shown as unavailable. If the Vercel deployment itself is bad, use the Root-Directory/promote rollback in `docs/cutover-rollback.md`.

### Level 2: stop the Lambdas and drain the queues

```bash
cd infra/stacks/storefront-sync/prod
for stage in gather enrich achievements year-review-close; do
  FUNCTION="savepoint-prod-storefront-${stage}"
  UUID=$(aws lambda list-event-source-mappings --function-name "$FUNCTION" --query 'EventSourceMappings[0].UUID' --output text)
  aws lambda update-event-source-mapping --uuid "$UUID" --no-enabled --query State --output text
done
aws sqs purge-queue --queue-url "$(terraform output -raw gather_queue_url)"
aws sqs purge-queue --queue-url "$(terraform output -raw enrich_queue_url)"
aws sqs purge-queue --queue-url "$(terraform output -raw achievements_queue_url)"
aws sqs purge-queue --queue-url "$(terraform output -raw year_review_close_queue_url)"
```

Check: each mapping reports `Disabling`/`Disabled`. Purge is rate-limited to once per minute per queue. Running `ImportJob` rows stay in a non-terminal status until the app's own recovery handles them; mark them failed by hand if needed. To resume, re-enable with `--enabled`, or run `terraform apply` in `prod/` (which restores `enabled = true` and shows the disable as drift).

### Level 3: stop shipping Lambda code

Delete the six repo variables; `deploy-lambdas` then skips cleanly:

```bash
for name in AWS_LAMBDA_DEPLOY_ROLE_ARN AWS_REGION STEAM_SYNC_GATHER_FUNCTION STEAM_SYNC_ENRICH_FUNCTION STEAM_SYNC_ACHIEVEMENTS_FUNCTION YEAR_REVIEW_CLOSE_FUNCTION; do
  gh variable delete "$name" --repo "$GH_REPO"
done
```

### Level 4: remove the stack

Order: `prod/` first, then `shared/`, bucket last. Destroying `prod/` deletes the SSM parameters, so their values are gone (re-enter them from the original sources on a rebuild).

```bash
cd infra/stacks/storefront-sync/prod && terraform destroy
cd ../shared
# If you imported a GitHub provider that other projects use, take it out of state first so destroy keeps it:
terraform state rm aws_iam_openid_connect_provider.github
terraform destroy
```

The state bucket is versioned; deleting it requires removing all object versions first, so only do that when you are sure the stack is gone for good.

## Adding the achievements worker (spec 033, slice 10)

For a stack that is already applied (steps 1-8 done). The `prod/` root gains `savepoint-prod-storefront-achievements` (queue + DLQ, Lambda, 7-day log group, execution role, event source mapping with batch size 1, `maximum_concurrency = 2` (the SQS minimum) and `ReportBatchItemFailures`). Gather gets `sqs:SendMessage` on the new queue and the env var `STEAM_ACHIEVEMENTS_QUEUE_URL`. The worker reuses the four existing SSM secrets (it reads `POSTGRES_PRISMA_URL` and `STEAM_API_KEY`); no new parameter is created and the Vercel env does not change.

Order matters: apply, set the GitHub variable, only then merge the PR that carries the `deploy.yml` change. `deploy-lambdas` calls `update-function-code` on `vars.STEAM_SYNC_ACHIEVEMENTS_FUNCTION`; unset, that call fails after gather and enrich were already updated.

1. Confirm the Steam key is a real value, not the placeholder (the worker would get 403s from Steam otherwise). This is a read-only check of the length only:

```bash
aws ssm get-parameter --name "/savepoint/prod/storefront-sync/STEAM_API_KEY" --with-decryption \
  --query 'length(Parameter.Value)' --output text
```

Expect `32`. If it is the placeholder (about 41), redo step 4 for `STEAM_API_KEY`.

2. Plan and read it:

```bash
cd infra/stacks/storefront-sync/prod
terraform init -backend-config=backend.hcl
terraform plan -out=plan.tfplan
terraform show plan.tfplan | less
```

Expect only creates for the new `...-achievements` resources (queue, DLQ and their module-internal policies, Lambda, execution role plus inline policy, log group, event source mapping) and in-place updates to three existing things: the gather IAM role policy (the `SendToDownstreamQueues` statement now lists both the enrich and achievements queue ARNs; the SID was renamed from `SendToDownstreamQueue`), the gather Lambda (new `STEAM_ACHIEVEMENTS_QUEUE_URL` env var) and the deploy role policy (third function ARN). Stop if anything is destroyed or replaced.

3. Apply the saved plan and check:

```bash
terraform apply plan.tfplan
terraform output -raw achievements_queue_url
terraform output -raw achievements_function_name   # savepoint-prod-storefront-achievements
aws lambda get-function-configuration --function-name "$(terraform output -raw achievements_function_name)" \
  --query '[Runtime,Architectures[0],Timeout,State]' --output text
aws lambda get-function-configuration --function-name "$(terraform output -raw gather_function_name)" \
  --query 'Environment.Variables.STEAM_ACHIEVEMENTS_QUEUE_URL' --output text
```

Expect `nodejs22.x arm64 60 Active` for the worker and the queue URL for gather.

4. Set the GitHub variable (repo variable, same as step 7):

```bash
gh variable set STEAM_SYNC_ACHIEVEMENTS_FUNCTION --repo "$GH_REPO" \
  --body "$(terraform -chdir=infra/stacks/storefront-sync/prod output -raw achievements_function_name)"
gh variable list --repo "$GH_REPO"
```

5. Merge. `deploy-lambdas` ships real code to all three functions. Check the run is green, then run one Steam sync from the app and confirm:

```bash
aws logs tail "/aws/lambda/savepoint-prod-storefront-achievements" --since 15m
aws sqs get-queue-attributes --queue-url "$(terraform output -raw achievements_queue_url)" \
  --attribute-names ApproximateNumberOfMessages ApproximateNumberOfMessagesNotVisible
aws sqs get-queue-attributes --queue-url "$(terraform output -json dead_letter_queue_urls | jq -r .achievements)" \
  --attribute-names ApproximateNumberOfMessages
```

Expect worker log lines, the main queue draining to 0 and the DLQ at 0. Achievements are best-effort: a message in the DLQ never affects the import job; inspect it, fix, and re-drive or purge.

Rollback for just this worker: disable its event source mapping (Level 2 above, stage `achievements`) and unset `STEAM_ACHIEVEMENTS_QUEUE_URL` on gather by reverting the Terraform change; gather then skips enqueueing achievements.

## Adding the year-review close worker (spec 033, slice 8)

For a stack that is already applied (steps 1-8 done). The `prod/` root gains `savepoint-prod-storefront-year-review-close` (queue + DLQ with the same settings as the gather queue, Lambda with a 120 s timeout and 512 MB, 7-day log group, execution role, event source mapping with batch size 1, `maximum_concurrency = 2` and `ReportBatchItemFailures`). The Lambda sends to its own queue (one `close` message per eligible user, then the next `sweep` page), so its role has `sqs:SendMessage` on that queue and it gets the env var `YEAR_REVIEW_CLOSE_QUEUE_URL` set to the queue's own URL. It reuses the four existing SSM secrets (it reads `POSTGRES_PRISMA_URL`); no new parameter is created and the Vercel env does not change. Nothing triggers the queue until the EventBridge Scheduler schedule from the next section is applied.

Order matters: apply, set the GitHub variable, only then merge the PR that carries the `deploy.yml` change. `deploy-lambdas` calls `update-function-code` on `vars.YEAR_REVIEW_CLOSE_FUNCTION`; unset, that call fails after the other three functions were already updated. The sweep must be live before 2027-01-01 14:00 UTC; close-on-read covers any gap.

1. Plan and read it:

```bash
cd infra/stacks/storefront-sync/prod
terraform init -backend-config=backend.hcl
terraform plan -out=plan.tfplan
terraform show plan.tfplan | less
```

Expect only creates for the new `...-year-review-close` resources (queue, DLQ and their module-internal policies, Lambda, execution role plus inline policy, log group, event source mapping) and one in-place update: the deploy role policy (fourth function ARN). Stop if anything is destroyed or replaced.

2. Apply the saved plan and check:

```bash
terraform apply plan.tfplan
terraform output -raw year_review_close_queue_url
terraform output -raw year_review_close_queue_arn
terraform output -raw year_review_close_function_name   # savepoint-prod-storefront-year-review-close
aws lambda get-function-configuration --function-name "$(terraform output -raw year_review_close_function_name)" \
  --query '[Runtime,Architectures[0],Timeout,State]' --output text
aws lambda get-function-configuration --function-name "$(terraform output -raw year_review_close_function_name)" \
  --query 'Environment.Variables.YEAR_REVIEW_CLOSE_QUEUE_URL' --output text
```

Expect `nodejs22.x arm64 120 Active` and the close queue URL (identical to the `year_review_close_queue_url` output).

3. Set the GitHub variable (repo variable, same as step 7):

```bash
gh variable set YEAR_REVIEW_CLOSE_FUNCTION --repo "$GH_REPO" \
  --body "$(terraform -chdir=infra/stacks/storefront-sync/prod output -raw year_review_close_function_name)"
gh variable list --repo "$GH_REPO"
```

4. Merge. `deploy-lambdas` ships real code to all four functions. Check the run is green and the function is no longer the stub:

```bash
aws lambda get-function-configuration --function-name "$(terraform output -raw year_review_close_function_name)" \
  --query '[LastUpdateStatus,CodeSize]' --output text
aws sqs get-queue-attributes --queue-url "$(terraform output -json dead_letter_queue_urls | jq -r '."year-review-close"')" \
  --attribute-names ApproximateNumberOfMessages
```

Expect `Successful` with a `CodeSize` above the stub's and the DLQ at 0. A message in the DLQ is a `close` or `sweep` that failed three times: inspect it, fix, and re-drive; close-on-read still serves the recap meanwhile.

Rollback for just this worker: disable its event source mapping (Level 2 above, stage `year-review-close`). Recaps are then closed on first read only.

## Adding the year-review sweep schedule (spec 033, slice 8)

For a stack that already has the year-review close worker applied (previous section). The `prod/` root gains:

- `savepoint-prod-year-review-sweep`: an EventBridge Scheduler schedule in the `default` group, `cron(0 14 1-3 1 ? *)` in UTC, flexible time window off, retry policy of 5 attempts within 1 hour. It sends the static body `{"v":1,"kind":"sweep"}` to the close queue `savepoint-prod-storefront-year-review-close`. The Lambda derives the year as the current UTC year minus 1, so the Jan 1 14:00 UTC run closes the year that just ended and the Jan 2 and Jan 3 runs are idempotent catch-ups (close-on-read still covers any gap).
- `savepoint-prod-storefront-year-review-sweep-schedule-dlq`: SQS standard queue (SSE-SQS, 14-day retention) that receives an event when Scheduler cannot deliver to the close queue after its retries.
- `savepoint-prod-year-review-sweep-scheduler`: the execution role. Trust: `scheduler.amazonaws.com` with `aws:SourceAccount` = this account and `aws:SourceArn` = the `default` schedule group of this region. Permission: `sqs:SendMessage` on the close queue and on the schedule DLQ, nothing else. Scheduler writes to its DLQ with this same role, so the DLQ ARN is in the policy.

No Lambda, queue or secret changes, no Vercel or GitHub changes. Apply this before 2027-01-01 14:00 UTC.

1. Plan and read it:

```bash
cd infra/stacks/storefront-sync/prod
terraform init -backend-config=backend.hcl
terraform plan -out=plan.tfplan
terraform show plan.tfplan | less
```

Expect only creates: the schedule, the DLQ queue, the execution role and its inline policy. Stop if anything is changed, destroyed or replaced.

2. Apply the saved plan and check:

```bash
terraform apply plan.tfplan
terraform output -raw year_review_sweep_schedule_name   # savepoint-prod-year-review-sweep
terraform output -raw year_review_sweep_schedule_arn
aws scheduler get-schedule --name "$(terraform output -raw year_review_sweep_schedule_name)" \
  --query '{state:State,expr:ScheduleExpression,tz:ScheduleExpressionTimezone,window:FlexibleTimeWindow.Mode,input:Target.Input,target:Target.Arn,dlq:Target.DeadLetterConfig.Arn}' --output json
```

Expect `state` `ENABLED`, `expr` `cron(0 14 1-3 1 ? *)`, `tz` `UTC`, `window` `OFF`, `input` `{"v":1,"kind":"sweep"}`, `target` the close queue ARN, and `dlq` the schedule DLQ ARN.

3. Test the queue and Lambda path with one manual sweep message (needs the close Lambda to be live with real code, see the previous section, step 4). This is the same body the schedule sends:

```bash
aws sqs send-message \
  --queue-url "$(terraform output -raw year_review_close_queue_url)" \
  --message-body '{"v":1,"kind":"sweep"}'
```

Before 2027-01-01 the sweep year is the current UTC year minus 1, that is 2025, which is before the first recap year, so the Lambda should enqueue no `close` messages. Check the Lambda ran and the queues are quiet:

```bash
aws logs tail "/aws/lambda/$(terraform output -raw year_review_close_function_name)" --since 10m
for url in "$(terraform output -json dead_letter_queue_urls | jq -r '."year-review-close"')" "$(terraform output -raw year_review_sweep_schedule_dlq_url)"; do
  aws sqs get-queue-attributes --queue-url "$url" \
    --attribute-names ApproximateNumberOfMessages --query 'Attributes.ApproximateNumberOfMessages' --output text
done
```

Expect a "Sweep page enqueued" log line with `enqueued: 0` and `0` in both DLQs. This test exercises the queue, the Lambda and its database access; it does not exercise the Scheduler role. The role is exercised only when the schedule fires, so step 4 is worth doing once.

4. Optional: prove Scheduler can assume the role and deliver, without waiting for January. Create a one-time schedule that reuses the same role, target and DLQ (it deletes itself after it runs). Pick a time a few minutes ahead, in UTC:

```bash
RUN_AT=$(date -u -v+5M +%Y-%m-%dT%H:%M:%S)   # macOS; on Linux: date -u -d '+5 min' +%Y-%m-%dT%H:%M:%S
aws scheduler create-schedule --name savepoint-prod-year-review-sweep-test \
  --schedule-expression "at(${RUN_AT})" --schedule-expression-timezone UTC \
  --flexible-time-window Mode=OFF --action-after-completion DELETE \
  --target "$(jq -nc \
    --arg arn "$(terraform output -raw year_review_close_queue_arn)" \
    --arg role "$(aws iam get-role --role-name savepoint-prod-year-review-sweep-scheduler --query Role.Arn --output text)" \
    --arg dlq "$(aws sqs get-queue-attributes --queue-url "$(terraform output -raw year_review_sweep_schedule_dlq_url)" --attribute-names QueueArn --query Attributes.QueueArn --output text)" \
    '{Arn:$arn,RoleArn:$role,Input:"{\"v\":1,\"kind\":\"sweep\"}",DeadLetterConfig:{Arn:$dlq}}')"
```

After the time passes, repeat the log and DLQ check from step 3: a new "Sweep page enqueued" line means the role works; a message in the schedule DLQ carries `ERROR_CODE` and `ERROR_MESSAGE` that say why not. The test schedule is outside Terraform and removes itself; if it is still listed (`aws scheduler list-schedules`), delete it with `aws scheduler delete-schedule --name savepoint-prod-year-review-sweep-test`.

5. After the real run (2027-01-01 14:00 UTC), confirm it fired and nothing is stuck:

```bash
aws logs tail "/aws/lambda/$(terraform output -raw year_review_close_function_name)" --since 2h | grep -E "Sweep page enqueued|Close"
aws sqs get-queue-attributes --queue-url "$(terraform output -raw year_review_sweep_schedule_dlq_url)" \
  --attribute-names ApproximateNumberOfMessages --query 'Attributes.ApproximateNumberOfMessages' --output text
```

Expect `enqueued` above 0 for the sweep (one `close` per eligible user) and `0` in the schedule DLQ. A message in the schedule DLQ means a sweep never reached the close queue; the Jan 2 and Jan 3 runs retry, and you can send the manual message from step 3 at any time (it is idempotent).

Rollback for just this schedule: add `state = "DISABLED"` to `aws_scheduler_schedule.year_review_sweep` and apply (or revert the commit that added it and apply, which deletes the schedule, DLQ and role). Recaps are then closed on first read only. A disabled schedule must be set back to `ENABLED` before 2027-01-01 14:00 UTC.

## Terraform in CI

Goal: changes to `prod/` (and `modules/pipeline/`) reach AWS through a PR, not from a laptop. `shared/` stays a hand apply: it holds the CI roles themselves, and keeping it out of CI means CI can never widen its own permissions.

| When | Workflow | Role | What it does |
|---|---|---|---|
| PR touching `infra/**` | `pr-checks-infra.yml`, job `plan` | `savepoint-ci-terraform-plan` (read-only, trusts `pull_request`) | Plans `shared/`, `prod/` and `infra/envs/dev` (production Cognito and the avatar bucket) without the state lock, posts one sticky comment per root (actions + addresses only; the repo is public, so the full plan never goes to the log) |
| Push to `main` touching `prod/`, `modules/`, `infra/envs/dev/`, `infra/envs/modules/`, the plan script or the workflow; or run by hand | `deploy.yml`, job `apply-infra` (before the Lambda deploy) | `savepoint-ci-terraform-apply` (trusts the `infra-production` environment only) | Re-plans `prod/` and `infra/envs/dev` against live state with the lock, applies each saved plan that has changes; one run at a time |

The apply role writes only what `prod/` manages, by name: SQS queues, Lambdas, log groups and IAM roles `savepoint-prod-*`, SSM parameters under `/savepoint/prod/storefront-sync/`, schedules `savepoint-prod-*`, and `storefront-sync/prod/*` in the state bucket. `iam:PassRole` is limited to those roles and to Lambda and Scheduler. The CI roles are named `savepoint-ci-*`, outside that prefix.

A name prefix alone would not stop escalation: the apply role could create a `savepoint-prod-*` role that trusts GitHub OIDC with any inline policy, then assume it. So every `savepoint-prod-*` role carries the permissions boundary `savepoint-ci-prod-workload-boundary` (owned by `shared/`), and the apply role can create a role, change its inline policy, or set its boundary only when that boundary is the one attached. It cannot remove or replace it, attach managed policies, or edit the boundary itself. The boundary is the most any workload role may do: use the pipeline queues, write function logs, read the pipeline secrets, and ship function code. A new resource type in `prod/`, or a workload role that needs a new action, needs a matching statement in `shared/ci-roles.tf` and a hand apply of `shared/` first, or the CI apply fails with `AccessDenied`.

Trust model: the plan job runs the PR's own code with the plan role. That role can read the prod state and the prod SSM secrets, because a plan refreshes them. Anyone who can push a branch here can read those secrets through a PR. That is the same group that can push to `main` and reach the `production` environment secrets today. Fork PRs get no OIDC token and skip the job. If `main` gets branch protection later, revisit this: limit the plan job to PRs from trusted authors or move it behind an environment.

CI reads only what is committed (`production.auto.tfvars` in `prod/` and `shared/` hold the account ID and region), plus the repository variables below. `AWS_REGION` is not a Terraform input and does not say where the stack is: CI uses it only as the AWS CLI session default, and the Lambda deploy reads the region from `prod/production.auto.tfvars`. A value set only in a local `prod/terraform.tfvars` (for example `max_receive_count`) does not reach CI, and the CI apply reverts it to the committed default. Change such a value in the variable's default in a PR instead.

Both jobs skip until the steps below are done, so they are safe to merge first.

### One-time bootstrap

1. Apply `shared/` by hand (an `aws login` profile needs the `credential_process` wrapper from "Before you start"):

   ```bash
   cd infra/stacks/storefront-sync/shared
   terraform init -backend-config=backend.hcl
   terraform plan -out=plan.tfplan   # expect: 6 to add, 0 to change, 0 to destroy
   terraform apply plan.tfplan
   cd -
   ```

2. Create the `infra-production` environment, deployable from `main` only (the apply role's trust matches `environment:infra-production`):

   ```bash
   gh api -X PUT "repos/${GH_REPO}/environments/infra-production" --input - <<'EOF'
   {"deployment_branch_policy": {"protected_branches": false, "custom_branch_policies": true}}
   EOF
   gh api -X POST "repos/${GH_REPO}/environments/infra-production/deployment-branch-policies" -f name=main -f type=branch
   ```

   Optional: add yourself as a required reviewer on that environment (Settings, Environments, `infra-production`) to approve each apply by hand.

3. Set the repository variables (`AWS_REGION` already exists from step 7). Run this from the repository root:

   ```bash
   SHARED="$(git rev-parse --show-toplevel)/infra/stacks/storefront-sync/shared"
   gh variable set AWS_TERRAFORM_PLAN_ROLE_ARN  --repo "$GH_REPO" --body "$(terraform -chdir=$SHARED output -raw ci_terraform_plan_role_arn)"
   gh variable set AWS_TERRAFORM_APPLY_ROLE_ARN --repo "$GH_REPO" --body "$(terraform -chdir=$SHARED output -raw ci_terraform_apply_role_arn)"
   PROD_TFVARS="$(git rev-parse --show-toplevel)/infra/stacks/storefront-sync/prod/terraform.tfvars"
   tfvar() { sed -n "s/^$1 *= *\"\(.*\)\"/\1/p" "$PROD_TFVARS"; }
   gh variable set VERCEL_TEAM_SLUG    --repo "$GH_REPO" --body "$(tfvar vercel_team_slug)"
   gh variable set VERCEL_PROJECT_NAME --repo "$GH_REPO" --body "$(tfvar vercel_project_name)"
   gh variable list --repo "$GH_REPO"   # check: no empty or <...> values
   ```

   Only if the state bucket is not the default `savepoint-tfstate-<account-id>`: set `TF_STATE_BUCKET` to its name, and set `state_bucket_name` in `shared/terraform.tfvars` before step 1 so the CI roles can reach it.

4. Smoke-test: `gh workflow run deploy.yml --repo "$GH_REPO"`, then `gh run watch`. A manual run applies both roots, reruns the migrations (a no-op) and ships the Lambda code again. The first run attaches the permissions boundary to the seven existing `savepoint-prod-*` roles: expect "7 to change". Every later run on an unchanged `prod/` says "No changes." Then push any change under `infra/` on a branch and open a PR: two plan comments appear.

### Day to day

- Change `prod/` or `modules/pipeline/` in a PR, read the plan comment, merge. The apply runs on `main`.
- Change `shared/` in a PR: the plan comment shows it, then apply it by hand after merge (step 1).
- A failed apply prints only Terraform's `Error:` blocks. The Lambda deploy is skipped after a failed apply. Fix forward in a PR, or rerun `deploy.yml` by hand once the cause is gone.
- `deploy.yml` applies infra before it ships Lambda code, and one run goes at a time, so an apply and a code deploy never overlap. The code deploy still waits out an update started outside CI.

## Move the stack to another AWS region

Use this to move `prod/` next to the database. Why: on 2026-12-03 the first "add all to library" sync timed out. The Lambdas ran in `eu-central-1` and Neon is in `us-east-1`, so every database round trip cost about 90 ms. An enrich chunk makes enough of them to pass its 60 s timeout. In the database's region a round trip takes a few milliseconds.

How it works. `aws_region` in `prod/production.auto.tfvars` is passed as `region` to every regional resource. A PR that changes it plans a replace in the new region:

- Replaced: the queues, DLQs and redrive policies, the Lambdas, event source mappings, log groups, SSM parameters, and the sweep schedule with its DLQ.
- Updated in place: the IAM roles and policies. IAM is global, so the role ARNs stay the same.
- Expected plan from `eu-central-1` to `us-east-1`: `Plan: 34 to add, 8 to change, 34 to destroy.`

AWS provider 6 stores each resource's region in state. Changing only the provider's `region` moves nothing: it would rewrite the region in the IAM policies and break the running stack. The explicit `region` arguments are what make the move a replace.

| Item | After the move |
|---|---|
| Queue URLs, Lambda ARNs, log groups | New, in the new region |
| SSM secrets | Recreated with the placeholder value; step 4 restores them |
| Lambda code | Shipped into the new functions by the same `deploy.yml` run, right after the apply |
| Vercel `STEAM_SYNC_GATHER_QUEUE_URL` | Changes (step 6) |
| Role ARNs (`AWS_SYNC_ROLE_ARN`, `AWS_LAMBDA_DEPLOY_ROLE_ARN`), function names, GitHub and Vercel `AWS_REGION`, state bucket, `shared/` | Unchanged |

Sync is unavailable from the apply until step 6. The steps take about 15 minutes when run in one sitting. Anything left in the old queues and DLQs is lost, and so are the old logs. Do not move during the year-review sweep window (Jan 1 to 3).

Run from the repository root with an admin profile, in bash or zsh (lists are arrays, because zsh does not split `$VAR` on spaces). Agents do not run these steps.

```bash
export OLD_REGION=eu-central-1 NEW_REGION=us-east-1 GH_REPO=NeiruBugz/play-later-v2
SSM_PREFIX=/savepoint/prod/storefront-sync
STAGING_PREFIX=/savepoint/tmp/storefront-sync
SECRETS=(POSTGRES_PRISMA_URL IGDB_CLIENT_ID IGDB_CLIENT_SECRET STEAM_API_KEY)
VERCEL_TEAM_SLUG=$(gh variable get VERCEL_TEAM_SLUG --repo "$GH_REPO")
VERCEL_PROJECT_NAME=$(gh variable get VERCEL_PROJECT_NAME --repo "$GH_REPO")
QUEUES=(gather gather-dlq enrich enrich-dlq achievements achievements-dlq year-review-close year-review-close-dlq year-review-sweep-schedule-dlq)
queue_depths() {
  for q in "${QUEUES[@]}"; do
    url=$(aws sqs get-queue-url --region "$1" --queue-name "savepoint-prod-storefront-$q" --query QueueUrl --output text) || continue
    printf '%s ' "$q"
    aws sqs get-queue-attributes --region "$1" --queue-url "$url" \
      --attribute-names ApproximateNumberOfMessages ApproximateNumberOfMessagesNotVisible \
      --query Attributes --output json | jq -c .
  done
}
```

### Step 0: preconditions

1. The app build that reads the SQS region from the queue URL is live on Production (`get-sync-queue.ts` uses `sqsRegionFromQueueUrl`). Without it, the app would sign requests to the new queue for the old region.
2. The AWS-managed SSM key exists in the new region: `aws kms describe-key --region "$NEW_REGION" --key-id alias/aws/ssm --query KeyMetadata.KeyState --output text` prints `Enabled`. On `NotFoundException`, store and delete one SecureString parameter in that region to create the key.
3. Nothing from the stack exists in the new region yet: `aws sqs list-queues --region "$NEW_REGION" --queue-name-prefix savepoint-prod-storefront` prints no `QueueUrls`.
4. No sync running. Run `queue_depths "$OLD_REGION"`; every queue must report `"0"` for both counters. The counts lag by about a minute, so repeat until two reads agree. Read a non-empty DLQ first if you need its messages.

### Step 1: stage the secrets in the new region

The apply deletes the old SSM parameters. Copy their values first, to a staging path outside the stack (encrypted, never on disk):

```bash
for name in "${SECRETS[@]}"; do
  value=$(aws ssm get-parameter --region "$OLD_REGION" --name "$SSM_PREFIX/$name" --with-decryption --query Parameter.Value --output text) || { echo "read failed: $name"; break; }
  aws ssm put-parameter --region "$NEW_REGION" --name "$STAGING_PREFIX/$name" --type SecureString --overwrite --value "$value" >/dev/null
done
unset value
aws ssm get-parameters-by-path --region "$NEW_REGION" --path "$STAGING_PREFIX" --query 'length(Parameters)'
```

Check: `4`.

### Step 2: open the cutover PR

Change one line, `aws_region = "us-east-1"` in `infra/stacks/storefront-sync/prod/production.auto.tfvars`, and open a PR. Check the `storefront-sync/prod` plan comment:

- `Plan: 34 to add, 8 to change, 34 to destroy.`
- Only `delete → create` of regional resources and `update` of IAM roles and policies.
- No `aws_iam_role` is deleted.

The other two roots say "No changes".

### Step 3: merge and watch the apply

Merge the PR, then `gh run watch` the `Deploy to Production` run. Check that the `Apply Infra (infra/stacks/storefront-sync/prod)` job summary says `Apply complete! Resources: 34 added, 8 changed, 34 destroyed.` The `Deploy Storefront Sync Lambdas` job then ships the code into the new region.

The new functions start with the placeholder secrets. Nothing invokes them yet: their queues are new and empty, and Vercel still points at the old queue until step 6.

### Step 4: restore the secrets

```bash
for name in "${SECRETS[@]}"; do
  value=$(aws ssm get-parameter --region "$NEW_REGION" --name "$STAGING_PREFIX/$name" --with-decryption --query Parameter.Value --output text) || { echo "read failed: $name"; break; }
  aws ssm put-parameter --region "$NEW_REGION" --name "$SSM_PREFIX/$name" --type SecureString --overwrite --value "$value" >/dev/null
done
unset value
STACK_NAMES=(); STAGING_NAMES=()
for name in "${SECRETS[@]}"; do STACK_NAMES+=("$SSM_PREFIX/$name"); STAGING_NAMES+=("$STAGING_PREFIX/$name"); done
aws ssm get-parameters --region "$NEW_REGION" --with-decryption --names "${STACK_NAMES[@]}" \
  --query "Parameters[?Value=='placeholder-set-with-aws-ssm-put-parameter'].Name"
```

Check: `[]` (no parameter still holds the placeholder). Then delete the staging copies:

```bash
aws ssm delete-parameters --region "$NEW_REGION" --names "${STAGING_NAMES[@]}"
```

### Step 5: check the Lambda code

```bash
aws lambda list-functions --region "$NEW_REGION" \
  --query "Functions[?starts_with(FunctionName,'savepoint-prod-storefront')].[FunctionName,CodeSize]" --output text
```

Check: four functions, each a few megabytes, not the 208-byte stub. If the code deploy failed, rerun it with `gh workflow run deploy.yml --repo "$GH_REPO" --ref main`.

### Step 6: point Vercel at the new queue

Run `vercel link` only in a temporary directory, because it writes `.env.local` and edits `.gitignore` wherever it runs:

```bash
url=$(aws sqs get-queue-url --region "$NEW_REGION" --queue-name savepoint-prod-storefront-gather --query QueueUrl --output text)
cd "$(mktemp -d)" && vercel link --yes --project "$VERCEL_PROJECT_NAME" --scope "$VERCEL_TEAM_SLUG"
vercel env rm STEAM_SYNC_GATHER_QUEUE_URL production --yes
printf '%s' "$url" | vercel env add STEAM_SYNC_GATHER_QUEUE_URL production
cd -
```

Then redeploy Production: in the dashboard, open Deployments, select the latest Production deployment and choose Redeploy. Leave Vercel `AWS_REGION` as it is; it is the avatar bucket's region.

### Step 7: smoke test

Start a Steam sync with "add all to library" in the app, then:

```bash
aws logs tail /aws/lambda/savepoint-prod-storefront-enrich --region "$NEW_REGION" --since 15m | rg 'Enrich chunk processed'
queue_depths "$NEW_REGION"
```

Check:

- Each chunk logs `"outcome":"processed"`, with `ms.total` far below the 60 s timeout; `ms.addAll` is where the old region lost its time.
- After the sync, every queue and DLQ reads `"0"`.
- Old region: `aws sqs list-queues --region "$OLD_REGION" --queue-name-prefix savepoint-prod-storefront` lists nothing.

Rolling back is the same procedure with the regions swapped: stage the secrets, then revert the cutover PR.

## Secret rotation checklist

Nothing in this stack stores a long-lived AWS key: GitHub and Vercel reach AWS through OIDC, so there is no AWS credential to rotate. What rotates is the four Lambda secrets and the database password, and each lives in more than one place.

Lambdas may keep a warm environment for a while after SSM changes. After any SSM rotation, force new execution environments by running the "Deploy to Production" workflow manually on `main` (`gh workflow run deploy.yml --repo "$GH_REPO" --ref main`, or Actions, Deploy to Production, Run workflow). The `deploy-lambdas` job calls `update-function-code`, which recycles the Lambda environments; the `migrate` job in the same run is a no-op when no migration is pending. Then run one sync. The workflow only runs on `main`; a dispatch from another branch skips both jobs.

| Secret | Update in (all of them) | Then |
|---|---|---|
| `STEAM_API_KEY` | SSM `/savepoint/prod/storefront-sync/STEAM_API_KEY`; Vercel `STEAM_API_KEY` (Production, and Development/Preview if set); local `savepoint-tanstack/.env` | Recycle Lambdas, run one sync |
| `IGDB_CLIENT_ID`, `IGDB_CLIENT_SECRET` (rotate together) | SSM both parameters; Vercel `IGDB_CLIENT_ID` and `IGDB_CLIENT_SECRET`; local `.env` | Recycle Lambdas, run one sync |
| Neon password (`POSTGRES_PRISMA_URL`) | Neon console first; then SSM `POSTGRES_PRISMA_URL`; Vercel `POSTGRES_PRISMA_URL` and `POSTGRES_URL_NON_POOLING`; GitHub environment secrets `POSTGRES_PRISMA_URL` and `POSTGRES_URL_NON_POOLING` (used by `deploy.yml` migrations); local `.env` | Redeploy Vercel Production, recycle Lambdas, run one sync, check DLQs |
| OIDC trust (nothing to rotate) | Only on renames: repo, `production` environment, Vercel team slug or project name | Update `prod/` and `shared/` vars, re-apply, rerun step 8 |

Put new values with the loop in step 4 (`--overwrite`), and check each with the version query there; the version must increase. After rotating, confirm both DLQs are empty:

```bash
cd infra/stacks/storefront-sync/prod
for url in $(terraform output -json dead_letter_queue_urls | jq -r '.[]'); do
  aws sqs get-queue-attributes --queue-url "$url" \
    --attribute-names ApproximateNumberOfMessages --query 'Attributes.ApproximateNumberOfMessages' --output text
done
```

Expect `0` for both.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `terraform init`: `Error: Unsupported Terraform Core version` | Not `1.14.6`; install exactly that version. |
| `terraform init`: access denied or `NoSuchBucket` | Wrong `backend.hcl` bucket/region, or the profile lacks `s3:GetObject`, `PutObject`, `DeleteObject`, `ListBucket` on the state bucket (locking writes `<key>.tflock`). |
| `Error acquiring the state lock` | A previous run died. Check nobody else is running Terraform, then `terraform force-unlock <lock-id>`. |
| `shared/` apply: `EntityAlreadyExists` for the GitHub provider | Skipped step 2; import it, then re-plan. |
| `prod/` plan: `no matching IAM OIDC Provider found` | `shared/` not applied, or `vercel_team_slug` differs between `shared/` and `prod/`. |
| Lambda invocation shows stub output after deploy | `deploy-lambdas` has not run yet (needs the merge to `main`), or its variables from step 7 are unset so it skipped. |
| `deploy-lambdas`: `Not authorized to perform sts:AssumeRoleWithWebIdentity` | The job lacks `environment: production` or `id-token: write`, or the repo or environment was renamed. |
| Vercel: `AccessDenied` on assume | Project not in Team issuer mode, project name in `prod/terraform.tfvars` differs from the real one, or the call came from Preview/Development. |
| Lambda: `ParameterNotFound` or `AccessDeniedException` on SSM | Step 4 not done, or `SSM_PARAM_PREFIX` differs from `terraform output ssm_parameter_prefix`. |
| A Lambda fails and the message lands in a DLQ after 3 receives | Read the DLQ message and the function's CloudWatch log group (`/aws/lambda/savepoint-prod-storefront-<stage>`, 7-day retention); fix, then redrive from the SQS console. |

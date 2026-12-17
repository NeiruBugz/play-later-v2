#!/usr/bin/env bash
# CI plan for one storefront-sync root, shared by the PR plan job and the apply job.
#
# Usage: ci-terraform-plan.sh <root-dir> <lock:true|false>
# Env:   STATE_REGION (state bucket region), TF_STATE_BUCKET (optional; defaults to the
#        bootstrap's savepoint-tfstate-<account-id>), RUNNER_TEMP, GITHUB_OUTPUT, TF_VAR_*
# Writes <root-dir>/ci.tfplan, $RUNNER_TEMP/plan-summary.md and `has_changes` to GITHUB_OUTPUT.
#
# The repo is public, so Actions logs are public: the full plan text never goes
# to the log, only resource addresses and actions. On failure only the
# `Error:` blocks are printed.
set -euo pipefail

root="$1"
lock="$2"
cd "$root"

print_errors() {
  sed -n '/^Error:/,/^$/p' "$1"
}

account_id="$(aws sts get-caller-identity --query Account --output text)"
state_bucket="${TF_STATE_BUCKET:-savepoint-tfstate-${account_id}}"

if ! terraform init -input=false -no-color -lockfile=readonly \
  -backend-config="bucket=${state_bucket}" \
  -backend-config="region=${STATE_REGION}" >"$RUNNER_TEMP/init.log" 2>&1; then
  print_errors "$RUNNER_TEMP/init.log"
  exit 1
fi

set +e
terraform plan -input=false -no-color -compact-warnings -lock="$lock" \
  -detailed-exitcode -out=ci.tfplan >"$RUNNER_TEMP/plan.log" 2>&1
plan_exit=$?
set -e

case "$plan_exit" in
  0) has_changes=false ;;
  2) has_changes=true ;;
  *)
    print_errors "$RUNNER_TEMP/plan.log"
    echo "terraform plan exited with $plan_exit" >&2
    exit 1
    ;;
esac
echo "has_changes=$has_changes" >>"$GITHUB_OUTPUT"

{
  echo "### Terraform plan: \`$root\`"
  echo
  grep -E '^(Plan:|No changes\.)' "$RUNNER_TEMP/plan.log" || true
  if [ "$has_changes" = true ]; then
    echo
    echo "| Action | Resource |"
    echo "| --- | --- |"
    terraform show -json ci.tfplan | jq -r '
      .resource_changes[]?
      | ((.change.actions | map(select(. != "no-op" and . != "read")))
          + (if .change.importing then ["import"] else [] end)) as $actions
      | select($actions != [])
      | "| `\($actions | join(" → "))` | `\(.address)` |"'
  fi
} >"$RUNNER_TEMP/plan-summary.md"

cat "$RUNNER_TEMP/plan-summary.md" >>"${GITHUB_STEP_SUMMARY:-/dev/null}"
cat "$RUNNER_TEMP/plan-summary.md"

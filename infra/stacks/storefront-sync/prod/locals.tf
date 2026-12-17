locals {
  project     = "savepoint"
  environment = "prod"

  required_tags = {
    Environment = local.environment
    Project     = local.project
    Owner       = var.owner
    ManagedBy   = "terraform"
  }

  vercel_oidc_host = "oidc.vercel.com/${var.vercel_team_slug}"
  github_oidc_host = "token.actions.githubusercontent.com"

  # Created by shared/ci-roles.tf; the CI apply role may only create or change
  # roles that carry it.
  workload_permissions_boundary_arn = "arn:aws:iam::${data.aws_caller_identity.current.account_id}:policy/savepoint-ci-prod-workload-boundary"
}

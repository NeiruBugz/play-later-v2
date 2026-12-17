output "vercel_oidc_provider_arn" {
  description = "Vercel OIDC provider ARN; prod/ looks it up by URL"
  value       = aws_iam_openid_connect_provider.vercel.arn
}

output "github_oidc_provider_arn" {
  description = "GitHub Actions OIDC provider ARN; prod/ looks it up by URL"
  value       = aws_iam_openid_connect_provider.github.arn
}

output "ci_terraform_plan_role_arn" {
  description = "Role pull_request runs assume to plan; set as the AWS_TERRAFORM_PLAN_ROLE_ARN repository variable"
  value       = aws_iam_role.ci_terraform_plan.arn
}

output "ci_terraform_apply_role_arn" {
  description = "Role the infra-production environment assumes to apply storefront-sync/prod; set as the AWS_TERRAFORM_APPLY_ROLE_ARN repository variable"
  value       = aws_iam_role.ci_terraform_apply.arn
}

output "prod_workload_boundary_arn" {
  description = "Permissions boundary every savepoint-prod-* role carries; prod/ builds the same ARN by name"
  value       = aws_iam_policy.prod_workload_boundary.arn
}

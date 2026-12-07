output "gather_queue_url" {
  description = "Vercel env STEAM_SYNC_GATHER_QUEUE_URL"
  value       = module.pipeline.gather_queue_url
}

output "enrich_queue_url" {
  description = "Enrich queue URL (already injected into the gather Lambda as STEAM_SYNC_ENRICH_QUEUE_URL)"
  value       = module.pipeline.enrich_queue_url
}

output "achievements_queue_url" {
  description = "Achievements queue URL (already injected into the gather Lambda as STEAM_ACHIEVEMENTS_QUEUE_URL)"
  value       = module.pipeline.achievements_queue_url
}

output "year_review_close_queue_url" {
  description = "Year-review close queue URL (already injected into the close Lambda as YEAR_REVIEW_CLOSE_QUEUE_URL)"
  value       = module.pipeline.year_review_close_queue_url
}

output "year_review_close_queue_arn" {
  description = "Year-review close queue ARN; the EventBridge Scheduler target for the yearly sweep"
  value       = module.pipeline.year_review_close_queue_arn
}

output "year_review_sweep_schedule_name" {
  description = "EventBridge Scheduler schedule that sends the yearly sweep message (cron(0 14 1-3 1 ? *) UTC)"
  value       = aws_scheduler_schedule.year_review_sweep.name
}

output "year_review_sweep_schedule_arn" {
  description = "ARN of the year-review sweep schedule"
  value       = aws_scheduler_schedule.year_review_sweep.arn
}

output "year_review_sweep_schedule_dlq_url" {
  description = "DLQ URL for sweep invocations the Scheduler could not deliver to the close queue; check it is empty after Jan 1"
  value       = module.year_review_sweep_schedule_dlq.queue_url
}

output "vercel_sqs_role_arn" {
  description = "Vercel env AWS_SYNC_ROLE_ARN"
  value       = aws_iam_role.vercel_sqs_send.arn
}

output "github_lambda_deploy_role_arn" {
  description = "GitHub repo variable for the deploy-lambdas job (role to assume via OIDC)"
  value       = aws_iam_role.github_lambda_deploy.arn
}

output "gather_function_name" {
  description = "GitHub repo variable: gather Lambda function name"
  value       = module.pipeline.function_names["gather"]
}

output "enrich_function_name" {
  description = "GitHub repo variable: enrich Lambda function name"
  value       = module.pipeline.function_names["enrich"]
}

output "achievements_function_name" {
  description = "GitHub repo variable: achievements Lambda function name"
  value       = module.pipeline.function_names["achievements"]
}

output "year_review_close_function_name" {
  description = "GitHub repo variable: year-review close Lambda function name"
  value       = module.pipeline.function_names["year-review-close"]
}

output "aws_region" {
  description = "Region for Vercel AWS_REGION and the GitHub region variable"
  value       = var.aws_region
}

output "ssm_parameter_prefix" {
  description = "SSM path prefix holding the Lambda secrets"
  value       = module.pipeline.ssm_parameter_prefix
}

output "ssm_parameter_names" {
  description = "Parameters to fill with aws ssm put-parameter --type SecureString --overwrite"
  value       = module.pipeline.ssm_parameter_names
}

output "dead_letter_queue_urls" {
  description = "DLQ URLs by pipeline stage"
  value       = module.pipeline.dead_letter_queue_urls
}

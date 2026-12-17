data "aws_caller_identity" "current" {}

data "aws_region" "current" {
  region = var.aws_region
}

locals {
  year_review_sweep_name = "${local.project}-${local.environment}-year-review-sweep"

  # Jan 1 14:00 UTC is after midnight in every time zone (UTC-12 included); Jan 2 and Jan 3 are idempotent catch-ups.
  year_review_sweep_schedule_expression = "cron(0 14 1-3 1 ? *)"
  year_review_sweep_message_body        = "{\"v\":1,\"kind\":\"sweep\"}"

  year_review_sweep_retry_maximum_attempts    = 5
  year_review_sweep_retry_maximum_age_seconds = 60 * 60
  year_review_sweep_dlq_retention_seconds     = 14 * 24 * 60 * 60
}

module "year_review_sweep_schedule_dlq" {
  #checkov:skip=CKV_TF_1: registry module pinned to an exact version, same as the pipeline queues
  source  = "terraform-aws-modules/sqs/aws"
  version = "5.2.2"

  region                    = var.aws_region
  name                      = "${local.project}-${local.environment}-storefront-year-review-sweep-schedule-dlq"
  message_retention_seconds = local.year_review_sweep_dlq_retention_seconds
  sqs_managed_sse_enabled   = true

  tags = merge(local.required_tags, {
    Name = "${local.project}-${local.environment}-storefront-year-review-sweep-schedule-dlq"
  })
}

resource "aws_scheduler_schedule" "year_review_sweep" {
  #checkov:skip=CKV_AWS_297: the payload is the static string {"v":1,"kind":"sweep"} with no sensitive data; the AWS owned key avoids a $1/month CMK
  region      = var.aws_region
  name        = local.year_review_sweep_name
  description = "Yearly sweep that closes every year-in-review recap (spec 033); sends one sweep message to the close queue on Jan 1-3 at 14:00 UTC"

  schedule_expression          = local.year_review_sweep_schedule_expression
  schedule_expression_timezone = "UTC"

  flexible_time_window {
    mode = "OFF"
  }

  target {
    arn      = module.pipeline.year_review_close_queue_arn
    role_arn = aws_iam_role.year_review_sweep_scheduler.arn
    input    = local.year_review_sweep_message_body

    retry_policy {
      maximum_retry_attempts       = local.year_review_sweep_retry_maximum_attempts
      maximum_event_age_in_seconds = local.year_review_sweep_retry_maximum_age_seconds
    }

    dead_letter_config {
      arn = module.year_review_sweep_schedule_dlq.queue_arn
    }
  }
}

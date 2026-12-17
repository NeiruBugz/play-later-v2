# =============================================================================
# GitHub Actions roles for Terraform on storefront-sync/prod and envs/dev
#
# envs/dev is production despite its name: the live Cognito pool, app client
# and avatar bucket. The apply role may update them but never create or
# delete the pool, client, Google provider, domain or bucket.
#
# plan:  assumed by pull_request runs; read-only.
# apply: assumed only by jobs in the `infra-production` environment (main only).
#
# Both are named `savepoint-ci-*`, outside the `savepoint-prod-*` prefix the
# apply role may write. The apply role may only create or change roles that
# carry the `savepoint-ci-prod-workload-boundary` permissions boundary, so a
# role it creates (even one trusting GitHub OIDC) can never exceed what the
# prod workload needs. This root is applied by hand; CI only applies
# storefront-sync/prod.
#
# Trust model: the plan role runs PR code. The provider decrypts the SSM
# secrets on refresh and the state holds them, so anyone who can open a
# same-repo PR can read them. That equals push access, which already reaches
# main and the `production` environment secrets. Fork PRs get no OIDC token.
# =============================================================================

data "aws_caller_identity" "current" {}

data "aws_cognito_user_pools" "live" {
  name = "savepoint-dev"
}

locals {
  github_oidc_host  = "token.actions.githubusercontent.com"
  account_id        = data.aws_caller_identity.current.account_id
  state_bucket_name = coalesce(var.state_bucket_name, "savepoint-tfstate-${local.account_id}")
  state_bucket_arn  = "arn:aws:s3:::${local.state_bucket_name}"

  prod_name_prefix = "savepoint-prod-"
  prod_ssm_prefix  = "savepoint/prod/storefront-sync/"

  prod_queue_arns         = "arn:aws:sqs:*:${local.account_id}:${local.prod_name_prefix}*"
  prod_function_arns      = "arn:aws:lambda:*:${local.account_id}:function:${local.prod_name_prefix}*"
  prod_log_group_arns     = "arn:aws:logs:*:${local.account_id}:log-group:/aws/lambda/${local.prod_name_prefix}*"
  prod_role_arns          = "arn:aws:iam::${local.account_id}:role/${local.prod_name_prefix}*"
  prod_ssm_parameter_arns = "arn:aws:ssm:*:${local.account_id}:parameter/${local.prod_ssm_prefix}*"
  prod_schedule_arns      = "arn:aws:scheduler:*:${local.account_id}:schedule/default/${local.prod_name_prefix}*"

  live_user_pool_arns   = data.aws_cognito_user_pools.live.arns
  live_bucket_arn       = "arn:aws:s3:::savepoint-dev-${local.account_id}-eu-central-1"
  live_s3_policy_arn    = "arn:aws:iam::${local.account_id}:policy/savepoint-dev-s3-access"
  state_keys_ci_applies = ["storefront-sync/prod/*", "envs/dev/*"]
}

# -----------------------------------------------------------------------------
# Trust
# -----------------------------------------------------------------------------

data "aws_iam_policy_document" "ci_terraform_plan_trust" {
  statement {
    sid     = "GithubPullRequestOidc"
    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.github.arn]
    }

    condition {
      test     = "StringEquals"
      variable = "${local.github_oidc_host}:aud"
      values   = ["sts.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "${local.github_oidc_host}:sub"
      values   = ["repo:${var.github_repository}:pull_request"]
    }
  }
}

data "aws_iam_policy_document" "ci_terraform_apply_trust" {
  statement {
    sid     = "GithubInfraProductionEnvironmentOidc"
    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.github.arn]
    }

    condition {
      test     = "StringEquals"
      variable = "${local.github_oidc_host}:aud"
      values   = ["sts.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "${local.github_oidc_host}:sub"
      values   = ["repo:${var.github_repository}:environment:infra-production"]
    }
  }
}

# -----------------------------------------------------------------------------
# Read: everything `terraform plan` refreshes, for both roots
# -----------------------------------------------------------------------------

data "aws_iam_policy_document" "ci_terraform_read" {
  # Unconditional: without s3:ListBucket, S3 answers a state object that does
  # not exist yet (a new root's first plan) with 403 instead of 404, and init
  # fails. The bucket holds only Terraform state.
  statement {
    sid       = "ListStateBucket"
    actions   = ["s3:ListBucket"]
    resources = [local.state_bucket_arn]
  }

  statement {
    sid       = "ReadState"
    actions   = ["s3:GetObject"]
    resources = ["${local.state_bucket_arn}/storefront-sync/*", "${local.state_bucket_arn}/envs/dev/*"]
  }

  statement {
    sid = "ReadQueues"
    actions = [
      "sqs:GetQueueAttributes",
      "sqs:GetQueueUrl",
      "sqs:ListQueueTags",
      "sqs:ListDeadLetterSourceQueues",
    ]
    resources = [local.prod_queue_arns]
  }

  statement {
    sid       = "ReadFunctions"
    actions   = ["lambda:Get*", "lambda:List*"]
    resources = [local.prod_function_arns]
  }

  statement {
    sid = "ReadEventSourceMappingsAndAccountLevelLists"
    actions = [
      "lambda:GetEventSourceMapping",
      "lambda:ListEventSourceMappings",
      "logs:DescribeLogGroups",
      "ssm:DescribeParameters",
      "kms:DescribeKey",
      "kms:ListAliases",
      "iam:ListOpenIDConnectProviders",
      "cognito-idp:DescribeUserPoolDomain",
      "cognito-idp:ListUserPools",
    ]
    resources = ["*"]
  }

  statement {
    sid = "ReadLiveUserPool"
    actions = [
      "cognito-idp:DescribeUserPool",
      "cognito-idp:GetUserPoolMfaConfig",
      "cognito-idp:DescribeUserPoolClient",
      "cognito-idp:DescribeIdentityProvider",
      "cognito-idp:ListTagsForResource",
    ]
    resources = local.live_user_pool_arns
  }

  statement {
    sid = "ReadLiveBucketConfiguration"
    actions = [
      "s3:ListBucket",
      "s3:GetAccelerateConfiguration",
      "s3:GetBucketAcl",
      "s3:GetBucketCORS",
      "s3:GetEncryptionConfiguration",
      "s3:GetLifecycleConfiguration",
      "s3:GetBucketLogging",
      "s3:GetBucketPolicy",
      "s3:GetReplicationConfiguration",
      "s3:GetBucketRequestPayment",
      "s3:GetBucketVersioning",
      "s3:GetBucketWebsite",
      "s3:GetBucketObjectLockConfiguration",
      "s3:GetBucketPublicAccessBlock",
      "s3:GetBucketTagging",
      "s3:ListTagsForResource",
    ]
    resources = [local.live_bucket_arn]
  }

  statement {
    sid       = "ReadEventSourceMappingTags"
    actions   = ["lambda:ListTags"]
    resources = ["arn:aws:lambda:*:${local.account_id}:event-source-mapping:*"]
  }

  statement {
    sid       = "ReadLogGroups"
    actions   = ["logs:ListTagsForResource", "logs:ListTagsLogGroup"]
    resources = [local.prod_log_group_arns]
  }

  statement {
    sid = "ReadRoles"
    actions = [
      "iam:GetRole",
      "iam:GetRolePolicy",
      "iam:ListRolePolicies",
      "iam:ListAttachedRolePolicies",
      "iam:ListRoleTags",
      "iam:ListInstanceProfilesForRole",
    ]
    resources = [
      local.prod_role_arns,
      "arn:aws:iam::${local.account_id}:role/savepoint-ci-*",
    ]
  }

  statement {
    sid = "ReadCiPolicies"
    actions = [
      "iam:GetPolicy",
      "iam:GetPolicyVersion",
      "iam:ListPolicyVersions",
      "iam:ListPolicyTags",
    ]
    resources = [
      "arn:aws:iam::${local.account_id}:policy/savepoint-ci-*",
      local.live_s3_policy_arn,
    ]
  }

  statement {
    sid = "ReadOidcProviders"
    actions = [
      "iam:GetOpenIDConnectProvider",
      "iam:ListOpenIDConnectProviderTags",
    ]
    resources = ["arn:aws:iam::${local.account_id}:oidc-provider/*"]
  }

  statement {
    sid       = "ReadParameters"
    actions   = ["ssm:GetParameter", "ssm:GetParameters", "ssm:ListTagsForResource"]
    resources = [local.prod_ssm_parameter_arns]
  }

  statement {
    sid       = "DecryptParametersThroughSsm"
    actions   = ["kms:Decrypt"]
    resources = ["*"]

    condition {
      test     = "StringLike"
      variable = "kms:ViaService"
      values   = ["ssm.*.amazonaws.com"]
    }
  }

  statement {
    sid       = "ReadSchedules"
    actions   = ["scheduler:GetSchedule", "scheduler:ListTagsForResource"]
    resources = [local.prod_schedule_arns]
  }
}

# -----------------------------------------------------------------------------
# Write: storefront-sync/prod resources only, by name prefix
# -----------------------------------------------------------------------------

data "aws_iam_policy_document" "ci_terraform_write_prod" {
  statement {
    sid       = "WriteStateAndLock"
    actions   = ["s3:PutObject", "s3:DeleteObject"]
    resources = [for key in local.state_keys_ci_applies : "${local.state_bucket_arn}/${key}"]
  }

  statement {
    sid = "UpdateLiveUserPool"
    actions = [
      "cognito-idp:UpdateUserPool",
      "cognito-idp:SetUserPoolMfaConfig",
      "cognito-idp:UpdateUserPoolClient",
      "cognito-idp:UpdateIdentityProvider",
      "cognito-idp:UpdateUserPoolDomain",
      "cognito-idp:TagResource",
      "cognito-idp:UntagResource",
    ]
    resources = local.live_user_pool_arns
  }

  statement {
    sid = "UpdateLiveBucketConfiguration"
    actions = [
      "s3:PutBucketCORS",
      "s3:PutBucketVersioning",
      "s3:PutBucketPublicAccessBlock",
      "s3:PutBucketTagging",
      "s3:TagResource",
      "s3:UntagResource",
    ]
    resources = [local.live_bucket_arn]
  }

  statement {
    sid = "UpdateLiveS3AccessPolicy"
    actions = [
      "iam:CreatePolicyVersion",
      "iam:DeletePolicyVersion",
      "iam:TagPolicy",
      "iam:UntagPolicy",
    ]
    resources = [local.live_s3_policy_arn]
  }

  statement {
    sid = "WriteQueues"
    actions = [
      "sqs:CreateQueue",
      "sqs:DeleteQueue",
      "sqs:SetQueueAttributes",
      "sqs:TagQueue",
      "sqs:UntagQueue",
    ]
    resources = [local.prod_queue_arns]
  }

  statement {
    sid = "WriteFunctions"
    actions = [
      "lambda:CreateFunction",
      "lambda:DeleteFunction",
      "lambda:UpdateFunctionConfiguration",
      "lambda:UpdateFunctionCode",
      "lambda:PutFunctionConcurrency",
      "lambda:DeleteFunctionConcurrency",
      "lambda:AddPermission",
      "lambda:RemovePermission",
      "lambda:TagResource",
      "lambda:UntagResource",
    ]
    resources = [local.prod_function_arns]
  }

  statement {
    sid = "WriteEventSourceMappingsForProdFunctions"
    actions = [
      "lambda:CreateEventSourceMapping",
      "lambda:UpdateEventSourceMapping",
      "lambda:DeleteEventSourceMapping",
    ]
    resources = ["*"]

    condition {
      test     = "ArnLike"
      variable = "lambda:FunctionArn"
      values   = [local.prod_function_arns]
    }
  }

  statement {
    sid       = "TagEventSourceMappings"
    actions   = ["lambda:TagResource", "lambda:UntagResource"]
    resources = ["arn:aws:lambda:*:${local.account_id}:event-source-mapping:*"]
  }

  statement {
    sid = "WriteLogGroups"
    actions = [
      "logs:CreateLogGroup",
      "logs:DeleteLogGroup",
      "logs:PutRetentionPolicy",
      "logs:DeleteRetentionPolicy",
      "logs:TagResource",
      "logs:UntagResource",
      "logs:TagLogGroup",
      "logs:UntagLogGroup",
    ]
    resources = [local.prod_log_group_arns]
  }

  statement {
    sid = "WriteProdRolesOnlyWithWorkloadBoundary"
    actions = [
      "iam:CreateRole",
      "iam:PutRolePolicy",
      "iam:DeleteRolePolicy",
      "iam:PutRolePermissionsBoundary",
    ]
    resources = [local.prod_role_arns]

    condition {
      test     = "StringEquals"
      variable = "iam:PermissionsBoundary"
      values   = [aws_iam_policy.prod_workload_boundary.arn]
    }
  }

  # These actions do not support the iam:PermissionsBoundary condition key.
  statement {
    sid = "ManageProdRoles"
    actions = [
      "iam:DeleteRole",
      "iam:UpdateRole",
      "iam:UpdateAssumeRolePolicy",
      "iam:TagRole",
      "iam:UntagRole",
    ]
    resources = [local.prod_role_arns]
  }

  statement {
    sid       = "PassProdRolesToLambdaAndScheduler"
    actions   = ["iam:PassRole"]
    resources = [local.prod_role_arns]

    condition {
      test     = "StringEquals"
      variable = "iam:PassedToService"
      values   = ["lambda.amazonaws.com", "scheduler.amazonaws.com"]
    }
  }

  statement {
    sid = "WriteParameters"
    actions = [
      "ssm:PutParameter",
      "ssm:DeleteParameter",
      "ssm:AddTagsToResource",
      "ssm:RemoveTagsFromResource",
    ]
    resources = [local.prod_ssm_parameter_arns]
  }

  statement {
    sid       = "EncryptParametersThroughSsm"
    actions   = ["kms:Encrypt", "kms:GenerateDataKey"]
    resources = ["*"]

    condition {
      test     = "StringLike"
      variable = "kms:ViaService"
      values   = ["ssm.*.amazonaws.com"]
    }
  }

  statement {
    sid = "WriteSchedules"
    actions = [
      "scheduler:CreateSchedule",
      "scheduler:UpdateSchedule",
      "scheduler:DeleteSchedule",
      "scheduler:TagResource",
      "scheduler:UntagResource",
    ]
    resources = [local.prod_schedule_arns]
  }
}

# -----------------------------------------------------------------------------
# Permissions boundary for every savepoint-prod-* role: the most any workload
# role may do. Changing it is a hand apply of this root.
# -----------------------------------------------------------------------------

data "aws_iam_policy_document" "prod_workload_boundary" {
  statement {
    sid = "UsePipelineQueues"
    actions = [
      "sqs:ReceiveMessage",
      "sqs:DeleteMessage",
      "sqs:GetQueueAttributes",
      "sqs:SendMessage",
    ]
    resources = [local.prod_queue_arns]
  }

  statement {
    sid       = "WriteFunctionLogs"
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${local.prod_log_group_arns}:*"]
  }

  statement {
    sid       = "ReadPipelineSecrets"
    actions   = ["ssm:GetParameters"]
    resources = [local.prod_ssm_parameter_arns]
  }

  statement {
    sid       = "DecryptPipelineSecretsThroughSsm"
    actions   = ["kms:Decrypt"]
    resources = ["*"]

    condition {
      test     = "StringLike"
      variable = "kms:ViaService"
      values   = ["ssm.*.amazonaws.com"]
    }
  }

  statement {
    sid = "ShipPipelineFunctionCode"
    actions = [
      "lambda:UpdateFunctionCode",
      "lambda:GetFunction",
      "lambda:GetFunctionConfiguration",
    ]
    resources = [local.prod_function_arns]
  }
}

resource "aws_iam_policy" "prod_workload_boundary" {
  name        = "savepoint-ci-prod-workload-boundary"
  description = "Permissions boundary on every savepoint-prod-* role; the CI apply role can only create or change roles that carry it"
  policy      = data.aws_iam_policy_document.prod_workload_boundary.json

  tags = merge(local.required_tags, {
    Name = "savepoint-ci-prod-workload-boundary"
  })
}

# -----------------------------------------------------------------------------
# Roles
# -----------------------------------------------------------------------------

resource "aws_iam_role" "ci_terraform_plan" {
  name                 = "savepoint-ci-terraform-plan"
  assume_role_policy   = data.aws_iam_policy_document.ci_terraform_plan_trust.json
  max_session_duration = 3600

  tags = merge(local.required_tags, {
    Name = "savepoint-ci-terraform-plan"
  })
}

resource "aws_iam_role_policy" "ci_terraform_plan_read" {
  name   = "terraform-plan-read"
  role   = aws_iam_role.ci_terraform_plan.id
  policy = data.aws_iam_policy_document.ci_terraform_read.json
}

resource "aws_iam_role" "ci_terraform_apply" {
  name                 = "savepoint-ci-terraform-apply"
  assume_role_policy   = data.aws_iam_policy_document.ci_terraform_apply_trust.json
  max_session_duration = 3600

  tags = merge(local.required_tags, {
    Name = "savepoint-ci-terraform-apply"
  })
}

resource "aws_iam_role_policy" "ci_terraform_apply_read" {
  name   = "terraform-plan-read"
  role   = aws_iam_role.ci_terraform_apply.id
  policy = data.aws_iam_policy_document.ci_terraform_read.json
}

resource "aws_iam_role_policy" "ci_terraform_apply_write" {
  name   = "terraform-apply-storefront-sync-prod"
  role   = aws_iam_role.ci_terraform_apply.id
  policy = data.aws_iam_policy_document.ci_terraform_write_prod.json
}

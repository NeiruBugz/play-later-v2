# Adopts the live production pool, client, Google provider, domain and avatar
# bucket into state on the first apply. Safe to keep: once imported they do
# nothing.

import {
  to = module.cognito.aws_cognito_user_pool.this
  id = "eu-central-1_GWahnCAoU"
}

import {
  to = module.cognito.aws_cognito_identity_provider.google[0]
  id = "eu-central-1_GWahnCAoU:Google"
}

import {
  to = module.cognito.aws_cognito_user_pool_client.web
  id = "eu-central-1_GWahnCAoU/1ce74fbobn111ekhp01lh6bo2o"
}

import {
  to = module.cognito.aws_cognito_user_pool_domain.this
  id = "savepoint-dev-dev"
}

import {
  to = module.s3.aws_s3_bucket.this
  id = "savepoint-dev-957991210274-eu-central-1"
}

import {
  to = module.s3.aws_s3_bucket_versioning.this
  id = "savepoint-dev-957991210274-eu-central-1"
}

import {
  to = module.s3.aws_s3_bucket_public_access_block.this
  id = "savepoint-dev-957991210274-eu-central-1"
}

import {
  to = module.s3.aws_s3_bucket_cors_configuration.this
  id = "savepoint-dev-957991210274-eu-central-1"
}

import {
  to = module.s3.aws_iam_policy.s3_access
  id = "arn:aws:iam::957991210274:policy/savepoint-dev-s3-access"
}

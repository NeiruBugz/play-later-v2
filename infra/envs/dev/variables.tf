variable "region" {
  type        = string
  description = "AWS region"
}

variable "project_name" {
  type        = string
  description = "Project/service name prefix"
}

variable "environment" {
  type        = string
  description = "Environment name"
  default     = "dev"
}

variable "app_url" {
  type        = string
  description = "Application base URL (e.g., http://localhost:6060)"
}

variable "domain_prefix" {
  type        = string
  description = "Cognito domain prefix (globally unique per region)"
}

variable "enable_cognito_native" {
  type        = bool
  description = "Whether to enable Cognito native (email/password) login"
  default     = false
}

variable "google_client_id" {
  type        = string
  description = "Google OAuth client ID for Cognito federation; production signs in only through Google"

  validation {
    condition     = length(var.google_client_id) > 0
    error_message = "google_client_id is required: without it the plan removes the Google identity provider and nobody can sign in."
  }
}

variable "google_client_secret" {
  type        = string
  description = "Google OAuth client secret for Cognito federation"
  default     = ""
}

variable "s3_bucket_name" {
  type        = string
  description = "Optional explicit S3 bucket name. Empty keeps the derived <project>-<env>-<account_id>-<region>. Pin it in tfvars to decouple the bucket from project_name"
  default     = ""
}

variable "s3_additional_allowed_origins" {
  type        = list(string)
  description = "Additional CORS allowed origins besides app_url"
  default     = []
}

variable "s3_ecs_task_role_name" {
  type        = string
  description = "Optional ECS task role name to attach S3 access policy"
  default     = ""
}

variable "extra_callback_urls" {
  type        = list(string)
  description = "Full callback URLs registered as-is, for paths other than /api/auth/callback/cognito"
  default     = []
}

variable "additional_callback_urls" {
  type        = list(string)
  description = "Additional app origins allowed as Cognito callback and logout URLs (e.g., Vercel preview deployments, or the previous origin during an address cutover)"
  default     = []
}

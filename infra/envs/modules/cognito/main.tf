resource "aws_cognito_user_pool" "this" {
  name                = "${var.name_prefix}-${var.environment}"
  deletion_protection = "ACTIVE"

  username_attributes      = ["email"]
  auto_verified_attributes = ["email"]

  password_policy {
    minimum_length    = 8
    require_lowercase = true
    require_numbers   = true
    require_symbols   = false
    require_uppercase = true
  }

  account_recovery_setting {
    recovery_mechanism {
      name     = "verified_email"
      priority = 1
    }
  }

  lifecycle {
    prevent_destroy = true
  }
}

locals {
  enable_google       = length(var.google_client_id) > 0
  enable_cognito_auth = var.enable_cognito_native
}

resource "aws_cognito_identity_provider" "google" {
  count         = local.enable_google ? 1 : 0
  user_pool_id  = aws_cognito_user_pool.this.id
  provider_name = "Google"
  provider_type = "Google"

  # Cognito fills in Google's endpoints and the username mapping itself;
  # declaring them keeps plans empty.
  provider_details = {
    client_id                     = var.google_client_id
    client_secret                 = var.google_client_secret
    authorize_scopes              = "openid email profile"
    attributes_url                = "https://people.googleapis.com/v1/people/me?personFields="
    attributes_url_add_attributes = "true"
    authorize_url                 = "https://accounts.google.com/o/oauth2/v2/auth"
    oidc_issuer                   = "https://accounts.google.com"
    token_request_method          = "POST"
    token_url                     = "https://www.googleapis.com/oauth2/v4/token"
  }

  attribute_mapping = {
    email    = "email"
    name     = "name"
    username = "sub"
  }

  # The secret is only sent when the provider is created. Rotate it in the
  # Cognito console; plans and CI never need it.
  lifecycle {
    ignore_changes = [provider_details["client_secret"]]
  }
}

locals {
  google_idp_name              = local.enable_google ? aws_cognito_identity_provider.google[0].provider_name : null
  base_providers               = local.enable_cognito_auth ? ["COGNITO"] : []
  supported_identity_providers = compact(concat(local.base_providers, local.google_idp_name == null ? [] : [local.google_idp_name]))
}

resource "aws_cognito_user_pool_client" "web" {
  name         = "${var.name_prefix}-${var.environment}-web"
  user_pool_id = aws_cognito_user_pool.this.id

  generate_secret                      = true
  prevent_user_existence_errors        = "ENABLED"
  enable_token_revocation              = true
  allowed_oauth_flows_user_pool_client = true
  allowed_oauth_flows                  = ["code"]
  allowed_oauth_scopes                 = ["openid", "email", "profile"]
  supported_identity_providers         = local.supported_identity_providers
  callback_urls                        = var.callback_urls
  logout_urls                          = var.logout_urls
  access_token_validity                = 60
  id_token_validity                    = 60
  refresh_token_validity               = 30
  token_validity_units {
    access_token  = "minutes"
    id_token      = "minutes"
    refresh_token = "days"
  }

  # Cognito never reports generate_secret, so an imported client reads it as
  # null; without this the plan replaces the client and its ID and secret.
  lifecycle {
    ignore_changes = [generate_secret]
  }
}

resource "aws_cognito_user_pool_domain" "this" {
  domain       = "${var.domain_prefix}-${var.environment}"
  user_pool_id = aws_cognito_user_pool.this.id

  lifecycle {
    prevent_destroy = true
  }
}

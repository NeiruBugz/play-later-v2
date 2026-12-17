region        = "eu-central-1"
project_name  = "savepoint"
environment   = "dev"
domain_prefix = "savepoint-dev"
app_url       = "https://savepoint-app.vercel.app"

google_client_id = "1094614312521-baev02th2odp0c0v1jburfbib3ipbcfr.apps.googleusercontent.com"

additional_callback_urls = [
  "http://localhost:6060",
  "https://continueapp.vercel.app",
]
extra_callback_urls = [
  "https://savepoint-app.vercel.app/api/auth/oauth2/callback/cognito",
]

s3_bucket_name = "savepoint-dev-957991210274-eu-central-1"
s3_additional_allowed_origins = [
  "http://localhost:6060",
  "http://127.0.0.1:6060",
  "https://playlater.vercel.app",
  " https://continueapp.vercel.app",
]

# Committed so CI plans and applies the same inputs; a change here is a PR.
aws_account_id = "957991210274"

# Next to the database (Neon). Changing it replaces the queues, Lambdas, SSM
# parameters and schedule in the new region: runbook, "Move the stack to
# another AWS region".
aws_region = "eu-central-1"

module "pipeline" {
  source = "../modules/pipeline"

  region = var.aws_region

  project           = local.project
  environment       = local.environment
  required_tags     = local.required_tags
  max_receive_count = var.max_receive_count

  permissions_boundary_arn = local.workload_permissions_boundary_arn
}

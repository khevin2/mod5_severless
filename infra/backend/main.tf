module "state_backend" {
  source = "./modules/state-backend"

  project     = local.project
  environment = var.environment
  aws_region  = var.aws_region
  tags        = local.common_tags
}

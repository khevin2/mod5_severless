locals {
  project = "serverless-task-manager"

  common_tags = {
    Project            = local.project
    Environment        = var.environment
    ManagedBy          = "Terraform"
    Course             = "AmaliTech-Serverless"
    Owner              = "AmaliTech-Learner"
    DataClassification = "Internal"
    Component          = "terraform-state"
  }
}

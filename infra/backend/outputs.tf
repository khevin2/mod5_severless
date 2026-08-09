output "state_bucket_name" {
  description = "Name of the S3 bucket that stores the main Terraform state."
  value       = module.state_backend.bucket_name
}

output "lock_table_name" {
  description = "Name of the DynamoDB table used for Terraform state locking."
  value       = module.state_backend.lock_table_name
}

output "main_backend_hcl" {
  description = "Non-secret S3 backend configuration for the parent infra root."
  value       = <<-EOT
    bucket         = "${module.state_backend.bucket_name}"
    key            = "${local.project}/${var.environment}/terraform.tfstate"
    region         = "${var.aws_region}"
    dynamodb_table = "${module.state_backend.lock_table_name}"
    encrypt        = true
  EOT
}

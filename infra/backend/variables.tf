variable "aws_region" {
  description = "Approved AWS Region for the Terraform backend resources."
  type        = string
  default     = "eu-north-1"

  validation {
    condition     = var.aws_region == "eu-north-1"
    error_message = "This assignment is approved only for eu-north-1."
  }
}

variable "environment" {
  description = "Environment whose state this backend protects."
  type        = string
  default     = "dev"

  validation {
    condition     = contains(["dev", "test"], var.environment)
    error_message = "Environment must be one of: dev, test."
  }
}

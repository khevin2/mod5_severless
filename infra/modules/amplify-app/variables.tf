variable "name" {
  type = string
}

variable "branch_name" {
  type = string
}

variable "repository_url" {
  type = string
}

variable "access_token" {
  type      = string
  sensitive = true
  default   = null
}

variable "build_spec" {
  type = string
}

variable "tags" {
  type = map(string)
}

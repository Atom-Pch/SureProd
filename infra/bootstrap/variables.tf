variable "aws_region" {
  description = "AWS region for bootstrap and production resources."
  type        = string
}

variable "project_name" {
  description = "Short lowercase project identifier used as a naming prefix."
  type        = string

  validation {
    condition     = can(regex("^[a-z0-9-]+$", var.project_name))
    error_message = "project_name must contain only lowercase letters, numbers, and hyphens."
  }
}

variable "github_name" {
  description = "GitHub name allowed to assume OIDC roles."
  type        = string
}

variable "github_repo" {
  description = "GitHub repository allowed to assume OIDC roles."
  type        = string
}

variable "budget_limit_usd" {
  description = "Monthly AWS cost budget threshold in USD."
  type        = string
}

variable "budget_alert_email" {
  description = "Email address that receives AWS Budget threshold alerts. Set in terraform.tfvars (gitignored)."
  type        = string
}

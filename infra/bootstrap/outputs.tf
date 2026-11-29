output "state_bucket_name" {
  description = "S3 bucket name for OpenTofu remote state."
  value       = aws_s3_bucket.tfstate.bucket
}

output "aws_region" {
  description = "AWS region where bootstrap resources were provisioned."
  value       = var.aws_region
}

output "github_oidc_provider_arn" {
  description = "ARN of the GitHub Actions OIDC identity provider."
  value       = aws_iam_openid_connect_provider.github.arn
}

output "github_plan_role_arn" {
  description = "IAM role ARN for GitHub Actions PR/main tofu plan (read-only + lockfile)."
  value       = aws_iam_role.github_plan.arn
}

output "github_apply_role_arn" {
  description = "IAM role ARN for GitHub Actions main-branch tofu apply."
  value       = aws_iam_role.github_apply.arn
}

output "budget_name" {
  description = "Name of the AWS monthly cost budget."
  value       = aws_budgets_budget.monthly_cost.name
}

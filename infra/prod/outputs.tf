output "instance_id" {
  description = "EC2 instance ID of the K3s production node."
  value       = aws_instance.k3s.id
}

output "ssm_connect_command" {
  description = "Keyless AWS SSM Session Manager command to connect to the K3s node."
  value       = "aws ssm start-session --target ${aws_instance.k3s.id} --region ${var.aws_region}"
}

output "cloudtrail_name" {
  description = "Name of the AWS CloudTrail management trail."
  value       = aws_cloudtrail.main.name
}

output "schedule_start_name" {
  description = "EventBridge Scheduler rule that starts the K3s node."
  value       = aws_scheduler_schedule.start_k3s.name
}

output "schedule_stop_name" {
  description = "EventBridge Scheduler rule that stops the K3s node."
  value       = aws_scheduler_schedule.stop_k3s.name
}

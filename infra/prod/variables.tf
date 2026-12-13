variable "aws_region" {
  description = "AWS region for production resources."
  type        = string
}

variable "project_name" {
  description = "Short lowercase project identifier used as a naming prefix."
  type        = string
}

variable "instance_type" {
  description = "EC2 instance type for the single-node K3s cluster (x86_64 to match local dev)."
  type        = string
}

variable "root_volume_size_gb" {
  description = "Encrypted gp3 root volume size in GiB."
  type        = number
}

variable "schedule_timezone" {
  description = "IANA timezone for EventBridge Scheduler start/stop rules."
  type        = string
}

variable "schedule_start_cron" {
  description = "EventBridge cron expression to start the K3s EC2 instance (default: 08:00 daily)."
  type        = string
}

variable "schedule_stop_cron" {
  description = "EventBridge cron expression to stop the K3s EC2 instance (default: 19:00 daily)."
  type        = string
}

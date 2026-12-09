# AWS EventBridge Scheduler Universal Targets for daily EC2 start/stop (zero Lambda needed).

data "aws_iam_policy_document" "scheduler_assume" {
  statement {
    effect  = "Allow"
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["scheduler.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "ec2_scheduler" {
  name               = "${var.project_name}-ec2-scheduler-role"
  assume_role_policy = data.aws_iam_policy_document.scheduler_assume.json
}

data "aws_iam_policy_document" "ec2_scheduler_permissions" {
  statement {
    sid    = "StartStopK3sInstanceOnly"
    effect = "Allow"
    actions = [
      "ec2:StartInstances",
      "ec2:StopInstances",
    ]
    resources = [aws_instance.k3s.arn]
  }
}

resource "aws_iam_role_policy" "ec2_scheduler" {
  name   = "${var.project_name}-ec2-scheduler-policy"
  role   = aws_iam_role.ec2_scheduler.id
  policy = data.aws_iam_policy_document.ec2_scheduler_permissions.json
}

resource "aws_scheduler_schedule" "start_k3s" {
  name                         = "${var.project_name}-start-k3s"
  description                  = "Start the SureProd K3s EC2 node on schedule."
  schedule_expression          = var.schedule_start_cron
  schedule_expression_timezone = var.schedule_timezone
  state                        = "ENABLED"

  flexible_time_window {
    mode = "OFF"
  }

  target {
    arn      = "arn:aws:scheduler:::aws-sdk:ec2:startInstances"
    role_arn = aws_iam_role.ec2_scheduler.arn

    input = jsonencode({
      InstanceIds = [aws_instance.k3s.id]
    })
  }
}

resource "aws_scheduler_schedule" "stop_k3s" {
  name                         = "${var.project_name}-stop-k3s"
  description                  = "Stop the SureProd K3s EC2 node on schedule to stay under budget."
  schedule_expression          = var.schedule_stop_cron
  schedule_expression_timezone = var.schedule_timezone
  state                        = "ENABLED"

  flexible_time_window {
    mode = "OFF"
  }

  target {
    arn      = "arn:aws:scheduler:::aws-sdk:ec2:stopInstances"
    role_arn = aws_iam_role.ec2_scheduler.arn

    input = jsonencode({
      InstanceIds = [aws_instance.k3s.id]
    })
  }
}

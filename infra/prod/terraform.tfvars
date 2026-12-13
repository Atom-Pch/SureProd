# Prod tfvars
# Common
aws_region   = "us-east-2"
project_name = "sureprod"

# EC2
instance_type       = "t3a.large"
root_volume_size_gb = 30

# Scheduler
schedule_timezone   = "Asia/Bangkok"
schedule_start_cron = "cron(0 8 * * ? *)"
schedule_stop_cron  = "cron(0 19 * * ? *)"

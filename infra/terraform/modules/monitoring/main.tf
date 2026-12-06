# Alarms that must reach a person. A message in a dead letter queue is an event a consumer failed to
# apply five times; it waits there until it is redriven (see shared/events/README.md).
# Alerts about pods, services and logs come from Prometheus and Grafana inside the cluster
# (k8s/platform/monitoring). Those run on the monitoring node, so they go silent when that node or the
# cluster network fails; the node status alarms below run outside the cluster and still fire then.

resource "aws_sns_topic" "alerts" {
  name = "${var.name}-alerts"
}

# AWS sends a confirmation e-mail; alarms are delivered only after the link in it is clicked.
resource "aws_sns_topic_subscription" "email" {
  count     = var.alert_email == null ? 0 : 1
  topic_arn = aws_sns_topic.alerts.arn
  protocol  = "email"
  endpoint  = var.alert_email
}

resource "aws_cloudwatch_metric_alarm" "dlq" {
  for_each = toset(var.dlq_names)

  alarm_name        = "${var.name}-${each.value}-not-empty"
  alarm_description = "Messages in ${each.value}: a consumer could not apply them. Fix the cause, then redrive."

  namespace   = "AWS/SQS"
  metric_name = "ApproximateNumberOfMessagesVisible"
  dimensions  = { QueueName = each.value }
  statistic   = "Maximum"
  period      = 300

  evaluation_periods  = 1
  comparison_operator = "GreaterThanThreshold"
  threshold           = 0
  treat_missing_data  = "notBreaching"

  alarm_actions = [aws_sns_topic.alerts.arn]
  ok_actions    = [aws_sns_topic.alerts.arn]
}

# A node that stopped answering: the instance (StatusCheckFailed_Instance) or the AWS host
# (StatusCheckFailed_System) failed its check. EC2 sends no data for a stopped instance, so nodes
# stopped by infra/scripts/power.sh stay quiet (notBreaching).
resource "aws_cloudwatch_metric_alarm" "node_status" {
  for_each = var.node_instance_ids

  alarm_name        = "${var.name}-${each.key}-status-check"
  alarm_description = "Node ${each.key} fails its EC2 status check. The in-cluster alerts may be down with it."

  namespace   = "AWS/EC2"
  metric_name = "StatusCheckFailed"
  dimensions  = { InstanceId = each.value }
  statistic   = "Maximum"
  period      = 60

  evaluation_periods  = 3
  comparison_operator = "GreaterThanOrEqualToThreshold"
  threshold           = 1
  treat_missing_data  = "notBreaching"

  alarm_actions = [aws_sns_topic.alerts.arn]
  ok_actions    = [aws_sns_topic.alerts.arn]
}

output "alerts_topic_arn" {
  value = aws_sns_topic.alerts.arn
}

output "node_status_alarm_names" {
  value = { for key, alarm in aws_cloudwatch_metric_alarm.node_status : key => alarm.alarm_name }
}

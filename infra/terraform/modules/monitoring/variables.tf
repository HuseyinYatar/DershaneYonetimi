variable "name" {
  type = string
}

variable "alert_email" {
  type = string
}

variable "dlq_names" {
  type = list(string)
}

variable "node_instance_ids" {
  description = "Host name (cp, w1, mon...) to EC2 instance id."
  type        = map(string)
}

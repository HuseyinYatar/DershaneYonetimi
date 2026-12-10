# Event wiring, the same in every environment (loaded automatically, no -var-file needed).
# Event lists follow the table in shared/events/README.md. A consumer that starts handling a new
# event type must add it here, otherwise SNS drops the event before it reaches the queue. A new
# queue or topic also needs its IAM entry in local.service_access (main.tf).

# "omr": the optical reading service (not written in this repository) publishes OmrResultReady here.
# It has no IAM entry in local.service_access yet; it gets one when the service is deployed.
topics = ["user", "attendance", "task", "exam-analysis", "messaging", "omr"]

subscriptions = {
  # Despite the name, also receives the phone scans (OmrResultReady): one queue per consumer.
  # Guardian links decide which guardian may read a student's results.
  "exam-analysis-user-events" = [
    {
      topic       = "user"
      event_types = ["UserUpdated", "StudentAddedToClassroom", "StudentRemovedFromClassroom", "GuardianLinked", "GuardianUnlinked"]
    },
    {
      topic       = "omr"
      event_types = ["OmrResultReady"]
    },
  ]
  "attendance-user-events" = [{
    topic       = "user"
    event_types = ["StudentAddedToClassroom", "StudentRemovedFromClassroom", "GuardianLinked", "GuardianUnlinked"]
  }]
  "notification-queue" = [
    {
      topic       = "user"
      event_types = ["UserUpdated", "GuardianLinked", "GuardianUnlinked"]
    },
    {
      topic = "exam-analysis"
    },
    {
      topic = "attendance"
    },
    {
      topic = "task"
    },
  ]
  "task-user-events" = [{
    topic       = "user"
    event_types = ["StudentAddedToClassroom", "StudentRemovedFromClassroom", "GuardianLinked", "GuardianUnlinked"]
  }]
  "messaging-user-events" = [{
    topic       = "user"
    event_types = ["UserUpdated"]
  }]
  # Confirms chat photos; unconfirmed ones are deleted by the file service after 7 days.
  "file-messaging-events" = [{
    topic       = "messaging"
    event_types = ["PhotoAttached"]
  }]
}

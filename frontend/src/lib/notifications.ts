import { studentPagePath } from "./guardian";

// The notification payload has no link field, so the destination is derived from the event type.
// Exam notifications go to the results list (the e-mail link carries the exam id, the in-app item does not).
// `studentId` is the student the page is about: the viewer, or a guardian's selected child. A guardian's
// notification does not say which child it is about either, so it opens the selected child's page
// (shortcut: wrong child possible with several children; the notification service keeps no student id).
export function notificationTarget(
  eventType: string,
  studentId: string,
  viewerId: string | undefined,
): string | null {
  switch (eventType) {
    case "TaskAssigned":
    case "TaskDueSoon":
    case "TaskOverdue":
    case "SubmissionGraded":
      // Guardians get TaskOverdue but have no task pages: the notification only informs.
      return studentId === viewerId ? "/tasks" : null;
    case "StudentAbsent":
    case "StudentExcusedByTeacher":
      return studentPagePath("attendance", studentId, viewerId);
    case "ExamResultsPublished":
    case "StudentResultAdded":
      return `/students/${studentId}/results`;
    default:
      return null;
  }
}

import { describe, expect, it } from "vitest";
import { notificationTarget } from "./notifications";

describe("notificationTarget", () => {
  it("opens a student's own pages", () => {
    expect(notificationTarget("TaskOverdue", "s-1", "s-1")).toBe("/tasks");
    expect(notificationTarget("StudentAbsent", "s-1", "s-1")).toBe("/attendance");
    expect(notificationTarget("ExamResultsPublished", "s-1", "s-1")).toBe("/students/s-1/results");
  });

  it("opens the selected child's pages for a guardian", () => {
    expect(notificationTarget("TaskOverdue", "c-1", "g-1")).toBe("/students/c-1/tasks");
    expect(notificationTarget("StudentExcusedByTeacher", "c-1", "g-1")).toBe(
      "/students/c-1/attendance",
    );
    expect(notificationTarget("StudentResultAdded", "c-1", "g-1")).toBe("/students/c-1/results");
  });

  it("opens nothing for an unknown event", () => {
    expect(notificationTarget("Unknown", "c-1", "g-1")).toBeNull();
  });
});

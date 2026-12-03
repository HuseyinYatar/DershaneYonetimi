import { describe, expect, it } from "vitest";
import { childLabel, childPath, studentPagePath } from "./guardian";

describe("childLabel", () => {
  it("names the child with the grade", () => {
    expect(childLabel({ firstName: "Ayşe", lastName: "Yılmaz", gradeLevel: 12 })).toBe(
      "Ayşe Yılmaz · 12. sınıf",
    );
  });

  it("falls back when parts are missing", () => {
    expect(childLabel({ firstName: "Ayşe" })).toBe("Ayşe");
    expect(childLabel({})).toBe("Öğrenci");
  });
});

describe("studentPagePath", () => {
  it("keeps a student's own pages at the short paths", () => {
    expect(studentPagePath("tasks", "s-1", "s-1")).toBe("/tasks");
    expect(studentPagePath("attendance", "s-1", "s-1")).toBe("/attendance");
  });

  it("puts a child's pages under the child's id for a guardian", () => {
    expect(studentPagePath("tasks", "c-1", "g-1")).toBe("/students/c-1/tasks");
    expect(studentPagePath("excuses", "c-1", "g-1")).toBe("/students/c-1/excuses");
  });
});

describe("childPath", () => {
  it("opens the same section for the other child", () => {
    expect(childPath("/students/c-1", "c-2")).toBe("/students/c-2");
    expect(childPath("/students/c-1/tasks", "c-2")).toBe("/students/c-2/tasks");
  });

  it("drops what belonged to the previous child", () => {
    expect(childPath("/students/c-1/results/m-9", "c-2")).toBe("/students/c-2/results");
    expect(childPath("/students/c-1/tasks/a-3", "c-2")).toBe("/students/c-2/tasks");
  });

  it("keeps other pages and moves the choice into the query", () => {
    expect(childPath("/notifications", "c-2")).toBe("/notifications?student=c-2");
  });
});

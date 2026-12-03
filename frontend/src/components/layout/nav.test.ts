import { describe, expect, it } from "vitest";
import { navForRoles } from "./nav";

describe("navForRoles", () => {
  it("gives students their own pages scoped to their id", () => {
    const items = navForRoles(["student"], "s-1");
    expect(items.map((item) => item.label)).toEqual([
      "Özet",
      "Denemeler",
      "Görevlerim",
      "Yoklama",
      "Mesajlar",
      "Bildirimler",
    ]);
    expect(items[0].to).toBe("/students/s-1");
    expect(items[1].to).toBe("/students/s-1/results");
  });

  it("shows four items in the phone tab bar, the rest under Daha fazla", () => {
    const items = navForRoles(["student"], "s-1");
    expect(items.filter((item) => item.tab).map((item) => item.label)).toEqual([
      "Özet",
      "Denemeler",
      "Görevlerim",
      "Yoklama",
    ]);
  });

  it("gives teachers their own overview, four tabs and no notifications", () => {
    const items = navForRoles(["teacher"], "t-1");
    expect(items.map((item) => [item.label, item.to, item.tab])).toEqual([
      ["Özet", "/", true],
      ["Yoklama", "/sessions", true],
      ["Görevler", "/given-tasks", true],
      ["Sınıflarım", "/classrooms", true],
      ["Denemeler", "/exams", false],
      ["Mesajlar", "/messages", false],
    ]);
    expect(items.some((item) => item.badge)).toBe(false);
  });

  it("gives admins the management pages, four of them in the tab bar", () => {
    const items = navForRoles(["admin"], "a-1");
    expect(items.map((item) => [item.label, item.to, item.tab])).toEqual([
      ["Kullanıcılar", "/users", true],
      ["Sınıflar", "/classrooms", true],
      ["Yoklama", "/sessions", true],
      ["Denemeler", "/exams", true],
      ["Haftalık program", "/schedules", false],
      ["Mazeretler", "/excuses", false],
    ]);
    expect(navForRoles(["admin", "super-admin"], "a-1")).toEqual(items);
  });

  it("keeps the overview and task pages for an admin who also teaches", () => {
    const items = navForRoles(["admin", "teacher"], "a-1");
    expect(items.slice(-2)).toMatchObject([
      { label: "Öğretmen özeti", to: "/overview", tab: false },
      { label: "Görevler", to: "/given-tasks", tab: false },
    ]);
  });

  it("gives guardians the selected child's pages and their notifications", () => {
    const items = navForRoles(["guardian"], "g-1", "c-1");
    expect(items.map((item) => [item.label, item.to, item.tab])).toEqual([
      ["Özet", "/students/c-1", true],
      ["Denemeler", "/students/c-1/results", true],
      ["Görevler", "/students/c-1/tasks", true],
      ["Yoklama", "/students/c-1/attendance", true],
      ["Mazeretler", "/students/c-1/excuses", false],
      ["Bildirimler", "/notifications?student=c-1", false],
    ]);
    expect(items.find((item) => item.badge)?.label).toBe("Bildirimler");
  });

  it("gives a guardian without a linked child the home page and notifications only", () => {
    expect(navForRoles(["guardian"], "g-1").map((item) => item.to)).toEqual([
      "/",
      "/notifications",
    ]);
  });

  it("returns nothing for roles without screens", () => {
    expect(navForRoles([], "x")).toEqual([]);
  });
});

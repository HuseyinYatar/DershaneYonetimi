import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GuardianHome } from "./GuardianHome";

const mocks = vi.hoisted(() => ({ useMe: vi.fn(), useMyChildren: vi.fn() }));
vi.mock("@/api/queries/user", () => mocks);
// The header's bell and avatar load their own data; they are not under test here.
vi.mock("@/components/layout/HeaderActions", () => ({ HeaderActions: () => null }));

const ayse = { studentId: "c-1", firstName: "Ayşe", lastName: "Yılmaz", gradeLevel: 12 };
const can = { studentId: "c-2", firstName: "Can", lastName: "Yılmaz", gradeLevel: 10 };

function renderHome() {
  render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<GuardianHome />} />
        <Route path="/students/:studentId" element={<p>Özet sayfası</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("GuardianHome", () => {
  beforeEach(() => mocks.useMe.mockReturnValue({ data: { firstName: "Fatma" } }));
  afterEach(cleanup);

  it("opens the only child's overview", () => {
    mocks.useMyChildren.mockReturnValue({ data: [ayse], isPending: false, isError: false });
    renderHome();
    expect(screen.getByText("Özet sayfası")).toBeTruthy();
  });

  it("lists several children to pick from", () => {
    mocks.useMyChildren.mockReturnValue({ data: [ayse, can], isPending: false, isError: false });
    renderHome();
    expect(
      screen.getByRole("link", { name: /Ayşe Yılmaz · 12\. sınıf/ }).getAttribute("href"),
    ).toBe("/students/c-1");
    expect(screen.getByRole("link", { name: /Can Yılmaz · 10\. sınıf/ })).toBeTruthy();
  });

  it("says so when no student is linked", () => {
    mocks.useMyChildren.mockReturnValue({ data: [], isPending: false, isError: false });
    renderHome();
    expect(screen.getByText("Size bağlı öğrenci yok")).toBeTruthy();
  });
});

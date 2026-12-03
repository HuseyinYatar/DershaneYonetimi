import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StudentRouteGuard } from "./StudentRouteGuard";

const mocks = vi.hoisted(() => ({ useActor: vi.fn(), useMyChildren: vi.fn() }));
vi.mock("@/auth/useActor", () => ({ useActor: mocks.useActor }));
vi.mock("@/api/queries/user", () => ({ useMyChildren: mocks.useMyChildren }));
// The header's bell and avatar load their own data; they are not under test here.
vi.mock("@/components/layout/HeaderActions", () => ({ HeaderActions: () => null }));

const CHILD = "d92679c9-3b9e-4790-8497-13e7b70721cc";

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <StudentRouteGuard>
        <p>Sayfa içeriği</p>
      </StudentRouteGuard>
    </MemoryRouter>,
  );
}

describe("StudentRouteGuard", () => {
  afterEach(cleanup);

  it("shows the 404 page instead of the page for a guardian's broken id", () => {
    mocks.useActor.mockReturnValue({ id: "g-1", roles: ["guardian"] });
    mocks.useMyChildren.mockReturnValue({ data: [{ studentId: CHILD }], isError: false });
    renderAt("/students/d92679c9-3b9e-4790-8497-13e7b70721/attendance");
    expect(screen.getByText("Sayfa bulunamadı")).toBeTruthy();
    expect(screen.queryByText("Sayfa içeriği")).toBeNull();
    expect(screen.getByRole("link", { name: "Ana sayfaya dön" }).getAttribute("href")).toBe("/");
  });

  it("opens a linked child's page", () => {
    mocks.useActor.mockReturnValue({ id: "g-1", roles: ["guardian"] });
    mocks.useMyChildren.mockReturnValue({ data: [{ studentId: CHILD }], isError: false });
    renderAt(`/students/${CHILD}/attendance`);
    expect(screen.getByText("Sayfa içeriği")).toBeTruthy();
  });

  it("leaves other pages alone", () => {
    mocks.useActor.mockReturnValue({ id: "s-1", roles: ["student"] });
    mocks.useMyChildren.mockReturnValue({ data: undefined, isError: false });
    renderAt("/tasks");
    expect(screen.getByText("Sayfa içeriği")).toBeTruthy();
  });
});

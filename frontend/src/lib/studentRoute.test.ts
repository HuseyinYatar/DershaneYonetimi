import { describe, expect, it } from "vitest";
import { studentRouteVerdict } from "./studentRoute";

const ME = "d92679c9-3b9e-4790-8497-13e7b70721cc";
const OTHER = "0b6f1a7e-2c4d-4e8f-9a1b-3c5d7e9f1a2b";

describe("studentRouteVerdict", () => {
  it("rejects an id that is not a UUID, for every role", () => {
    expect(
      studentRouteVerdict("d92679c9-3b9e-4790-8497-13e7b70721", ["teacher"], "t", undefined),
    ).toBe("notFound");
    expect(studentRouteVerdict("abc123", ["student"], ME, undefined)).toBe("notFound");
    expect(studentRouteVerdict("", ["guardian"], "g", [ME])).toBe("notFound");
  });

  it("lets a student open only their own pages", () => {
    expect(studentRouteVerdict(ME, ["student"], ME, undefined)).toBe("allowed");
    expect(studentRouteVerdict(OTHER, ["student"], ME, undefined)).toBe("notFound");
  });

  it("lets a guardian open only linked children, once the list is known", () => {
    expect(studentRouteVerdict(ME, ["guardian"], "g", undefined)).toBe("pending");
    expect(studentRouteVerdict(ME, ["guardian"], "g", [ME])).toBe("allowed");
    expect(studentRouteVerdict(OTHER, ["guardian"], "g", [ME])).toBe("notFound");
  });

  it("leaves teachers and admins to the services", () => {
    expect(studentRouteVerdict(OTHER, ["teacher"], "t", undefined)).toBe("allowed");
    expect(studentRouteVerdict(OTHER, ["admin", "guardian"], "a", [])).toBe("allowed");
  });
});

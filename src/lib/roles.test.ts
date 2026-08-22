import { describe, expect, it } from "vitest";
import { SECURITY_ROLES, normaliseRole, roleLabel } from "./roles";

describe("normaliseRole", () => {
  // Every spelling below was found in the live database before the roles were
  // folded together, across personnel.skills and shifts.role.
  it.each([
    ["door_supervisor", "door_supervisor"],
    ["Door Supervisor", "door_supervisor"],
    ["Door Supervision", "door_supervisor"],
    ["Door Security", "door_supervisor"],
    ["security_guard", "security_guard"],
    ["Security Officer", "security_guard"],
    ["Floor Security", "security_guard"],
    ["Event Security", "security_guard"],
    ["VIP Security", "security_guard"],
    ["cctv", "cctv_operator"],
    ["CCTV Operation", "cctv_operator"],
    ["CCTV Operator", "cctv_operator"],
  ])("folds %s onto %s", (input, expected) => {
    expect(normaliseRole(input)).toBe(expected);
  });

  it("ignores case, padding and underscores", () => {
    expect(normaliseRole("  DOOR_SUPERVISOR  ")).toBe("door_supervisor");
  });

  it("returns null for anything that is not one of our roles", () => {
    expect(normaliseRole("Bar Staff")).toBeNull();
    expect(normaliseRole("")).toBeNull();
    expect(normaliseRole(null)).toBeNull();
  });

  it("leaves every canonical id unchanged", () => {
    for (const role of SECURITY_ROLES) {
      expect(normaliseRole(role.id)).toBe(role.id);
    }
  });
});

describe("roleLabel", () => {
  it("never shows a raw id to a person", () => {
    expect(roleLabel("door_supervisor")).toBe("Door Supervisor");
    expect(roleLabel("cctv_operator")).toBe("CCTV Operator");
  });

  it("keeps a role an agency typed rather than guessing at it", () => {
    expect(roleLabel("crowd marshal")).toBe("Crowd Marshal");
  });

  it("falls back to Security when there is nothing to show", () => {
    expect(roleLabel(null)).toBe("Security");
  });
});

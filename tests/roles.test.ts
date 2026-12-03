import { describe, expect, it } from "vitest";
import { can, CAPABILITIES } from "@/lib/permissions";
import { homeHref, navFor, ROLE_LABEL } from "@/lib/roles";
import type { Role } from "@/db/schema";

const ROLES: Role[] = ["OWNER", "MANAGER", "SUPERVISOR", "WORKER"];
const segs = (r: Role) => navFor(r).map((i) => i.segment);

describe("role model", () => {
  it("has a label for every role", () => {
    for (const r of ROLES) expect(ROLE_LABEL[r].length).toBeGreaterThan(0);
  });
  it("gives owner and manager everything, workers only read access to work", () => {
    for (const c of CAPABILITIES) { expect(can("OWNER", c)).toBe(true); expect(can("MANAGER", c)).toBe(true); }
    expect(CAPABILITIES.filter((c) => can("WORKER", c)).sort()).toEqual(["members:view", "projects:view", "tasks:view"]);
  });
  it("lets supervisors see the dashboard and create projects, but not manage people or settings", () => {
    expect(can("SUPERVISOR", "dashboard:view")).toBe(true);
    expect(can("SUPERVISOR", "projects:create")).toBe(true);
    for (const c of ["members:invite", "members:deactivate", "company:manage_settings", "projects:archive", "expenses:view_all"] as const) expect(can("SUPERVISOR", c)).toBe(false);
  });
  it("never exposes the company dashboard to workers", () => {
    expect(can("WORKER", "dashboard:view")).toBe(false);
  });
});

describe("role-specific navigation", () => {
  it("shows owners and managers the office view", () => {
    for (const r of ["OWNER", "MANAGER"] as const) expect(segs(r)).toEqual(["overview", "projects", "tasks", "expenses", "team"]);
  });
  it("starts supervisors with Today", () => {
    expect(segs("SUPERVISOR")[0]).toBe("today");
  });
  it("keeps workers to Today, their tasks and account", () => {
    expect(segs("WORKER")).toEqual(["today", "tasks", "settings"]);
    expect(navFor("WORKER").find((i) => i.segment === "tasks")?.query).toBe("assignee=me");
  });
  it("fits at most 5 items in the phone tab bar for every role", () => {
    for (const r of ROLES) expect(navFor(r).filter((i) => i.bottom).length).toBeLessThanOrEqual(5);
  });
  it("sends each role to its own home", () => {
    expect(homeHref("OWNER", "c1")).toBe("/c/c1/overview");
    expect(homeHref("MANAGER", "c1")).toBe("/c/c1/overview");
    expect(homeHref("SUPERVISOR", "c1")).toBe("/c/c1/today");
    expect(homeHref("WORKER", "c1")).toBe("/c/c1/today");
  });
  it("only links to expenses for roles that can have expense access", () => {
    expect(segs("WORKER")).not.toContain("expenses");
  });
});

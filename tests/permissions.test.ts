import { describe, expect, it, beforeEach } from "vitest";
import { can } from "@/lib/permissions";
import { rateLimit, resetRateLimits } from "@/lib/rate-limit";
import { safeRedirect } from "@/lib/validation";

describe("permissions matrix", () => {
  it("lets only owners and admins invite and deactivate", () => {
    expect(can("OWNER", "members:invite")).toBe(true);
    expect(can("MANAGER", "members:deactivate")).toBe(true);
    expect(can("SUPERVISOR", "members:invite")).toBe(false);
    expect(can("WORKER", "members:invite")).toBe(false);
  });
  it("lets members view the team but not manage settings", () => {
    expect(can("WORKER", "members:view")).toBe(true);
    expect(can("WORKER", "company:manage_settings")).toBe(false);
    expect(can("WORKER", "projects:create")).toBe(false);
    expect(can("WORKER", "projects:view")).toBe(true);
    expect(can("SUPERVISOR", "projects:archive")).toBe(false);
    expect(can("SUPERVISOR", "projects:create")).toBe(true);
  });
});

describe("rateLimit", () => {
  beforeEach(resetRateLimits);
  it("blocks after the limit and recovers after the window", () => {
    for (let i = 0; i < 3; i++) rateLimit("k", 3, 1000, 0);
    expect(() => rateLimit("k", 3, 1000, 500)).toThrow();
    expect(() => rateLimit("k", 3, 1000, 1500)).not.toThrow();
  });
});

describe("safeRedirect", () => {
  it("allows relative paths only", () => {
    expect(safeRedirect("/c/123")).toBe("/c/123");
    expect(safeRedirect("//evil.com")).toBe("/");
    expect(safeRedirect("https://evil.com")).toBe("/");
    expect(safeRedirect("/\\evil.com")).toBe("/");
    expect(safeRedirect(undefined)).toBe("/");
  });
});

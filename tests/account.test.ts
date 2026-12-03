import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { activityEvents, companies, passwordResets, users } from "@/db/schema";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { createCompany, getCompanyForMember, updateCompanySettings } from "@/server/services/companies";
import { acceptInvitation, createInvitation } from "@/server/services/members";
import { changePassword, createPasswordReset, getProfile, isResetTokenValid, registerUser, resetPassword, updateProfile, verifyCredentials } from "@/server/services/users";

const run = Math.random().toString(36).slice(2, 8);
const email = (n: string) => `${n}-${run}@test.example`;
const OLD = "correct-horse-battery", NEW = "another-long-password-1";
let owner: string, pm: string, outsider: string, acme: string, globex: string;

beforeAll(async () => {
  const mk = async (n: string) => (await registerUser({ name: n, email: email(n), password: OLD })).id;
  [owner, pm, outsider] = (await Promise.all(["owner", "pm", "outsider"].map(mk))) as [string, string, string];
  acme = (await createCompany(owner, { name: "Acme Build" })).id;
  globex = (await createCompany(outsider, { name: "Globex" })).id;
  await acceptInvitation(pm, (await createInvitation(owner, acme, { email: email("pm"), role: "SUPERVISOR" })).token);
});
afterAll(async () => {
  await db.delete(companies).where(inArray(companies.id, [acme, globex]));
  await db.delete(users).where(inArray(users.id, [owner, pm, outsider]));
});

describe("password reset", () => {
  it("returns nothing for unknown or malformed emails", async () => {
    expect(await createPasswordReset("nobody@test.example")).toBeNull();
    expect(await createPasswordReset("not-an-email")).toBeNull();
  });
  it("stores only a hash, and works exactly once", async () => {
    const r = await createPasswordReset(email("owner"));
    expect(r).not.toBeNull();
    const rows = await db.select().from(passwordResets).where(eq(passwordResets.userId, owner));
    expect(rows.some((x) => x.tokenHash === r!.token)).toBe(false);
    expect(await isResetTokenValid(r!.token)).toBe(true);
    await resetPassword(r!.token, NEW);
    expect(await verifyCredentials({ email: email("owner"), password: NEW })).not.toBeNull();
    expect(await verifyCredentials({ email: email("owner"), password: OLD })).toBeNull();
    expect(await isResetTokenValid(r!.token)).toBe(false);
    await expect(resetPassword(r!.token, "yet-another-password-2")).rejects.toBeInstanceOf(ValidationError); // single use
  });
  it("invalidates earlier links when a new one is requested", async () => {
    const a = await createPasswordReset(email("pm"));
    const b = await createPasswordReset(email("pm"));
    expect(await isResetTokenValid(a!.token)).toBe(false);
    expect(await isResetTokenValid(b!.token)).toBe(true);
  });
  it("rejects expired tokens, bad tokens and weak passwords without consuming the token", async () => {
    const r = await createPasswordReset(email("pm"));
    await expect(resetPassword(r!.token, "short")).rejects.toThrow();
    expect(await isResetTokenValid(r!.token)).toBe(true); // weak password didn't burn it
    await expect(resetPassword("garbage-token", NEW)).rejects.toBeInstanceOf(ValidationError);
    await db.update(passwordResets).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(passwordResets.userId, pm));
    expect(await isResetTokenValid(r!.token)).toBe(false);
    await expect(resetPassword(r!.token, NEW)).rejects.toBeInstanceOf(ValidationError);
  });
});

describe("account", () => {
  it("updates the profile name", async () => {
    await updateProfile(pm, { name: "  Pete Manager " });
    expect((await getProfile(pm)).name).toBe("Pete Manager");
    await expect(updateProfile(pm, { name: "  " })).rejects.toThrow();
  });
  it("changes the password only with the correct current one", async () => {
    await expect(changePassword(pm, { currentPassword: "wrong-password-x", newPassword: NEW })).rejects.toBeInstanceOf(ValidationError);
    await expect(changePassword(pm, { currentPassword: OLD, newPassword: OLD })).rejects.toBeInstanceOf(ValidationError);
    await expect(changePassword(pm, { currentPassword: OLD, newPassword: "short" })).rejects.toThrow();
    await changePassword(pm, { currentPassword: OLD, newPassword: NEW });
    expect(await verifyCredentials({ email: email("pm"), password: NEW })).not.toBeNull();
    expect(await verifyCredentials({ email: email("pm"), password: OLD })).toBeNull();
  });
});

describe("company settings", () => {
  const valid = { name: "Acme Gradba", timezone: "Europe/Berlin", defaultCurrency: "mkd" };
  it("lets owners update and records what changed", async () => {
    const c = await updateCompanySettings(owner, acme, valid);
    expect(c).toMatchObject({ name: "Acme Gradba", timezone: "Europe/Berlin", defaultCurrency: "MKD" });
    const [ev] = await db.select().from(activityEvents).where(and(eq(activityEvents.companyId, acme), eq(activityEvents.action, "company.updated")));
    expect(ev?.metadata).toEqual({ fields: ["name", "timezone", "defaultCurrency"] });
    expect((await getCompanyForMember(owner, acme)).company.timezone).toBe("Europe/Berlin");
  });
  it("is restricted by role and tenant", async () => {
    await expect(updateCompanySettings(pm, acme, valid)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(updateCompanySettings(outsider, acme, valid)).rejects.toBeInstanceOf(NotFoundError);
    await expect(updateCompanySettings(owner, globex, valid)).rejects.toBeInstanceOf(NotFoundError);
  });
  it("validates time zone and currency", async () => {
    await expect(updateCompanySettings(owner, acme, { ...valid, timezone: "Mars/Olympus" })).rejects.toThrow();
    await expect(updateCompanySettings(owner, acme, { ...valid, defaultCurrency: "EURO" })).rejects.toThrow();
    await expect(updateCompanySettings(owner, acme, { ...valid, name: "A" })).rejects.toThrow();
  });
});

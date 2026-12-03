import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { activityEvents, companies, joinRequests, memberships, users } from "@/db/schema";
import { ConflictError, ForbiddenError, InvalidInvitationError, NotFoundError, ValidationError } from "@/lib/errors";
import { createInvitation } from "@/server/services/members";
import {
  decideJoinRequest, formatJoinCode, generateJoinCode, getInvitationPreview, getJoinCode, listMyJoinRequests,
  listPendingJoinRequests, normalizeJoinCode, registerCompanyOwner, registerWithInvitation, requestToJoin, setJoinCode,
} from "@/server/services/onboarding";
import { registerUser } from "@/server/services/users";
import { requireMembership } from "@/server/tenant";

const run = Math.random().toString(36).slice(2, 8);
const email = (n: string) => `${n}-${run}@test.example`;
const pw = "correct-horse-battery";
const created: { users: string[]; companies: string[] } = { users: [], companies: [] };
const owner = async (n: string, company = `Co ${n}`) => {
  const r = await registerCompanyOwner({ name: n, email: email(n), password: pw, companyName: company });
  created.users.push(r.userId); created.companies.push(r.companyId);
  return r;
};
const plain = async (n: string) => { const u = await registerUser({ name: n, email: email(n), password: pw }); created.users.push(u.id); return u.id; };

afterAll(async () => {
  await db.delete(companies).where(inArray(companies.id, created.companies));
  await db.delete(users).where(inArray(users.id, created.users));
});

describe("journey 1: company owner", () => {
  it("creates account, workspace and OWNER membership together", async () => {
    const r = await owner("olga", "Olga Build");
    expect((await requireMembership(r.userId, r.companyId)).role).toBe("OWNER");
    const [c] = await db.select().from(companies).where(eq(companies.id, r.companyId));
    expect(c).toMatchObject({ name: "Olga Build", defaultCurrency: "EUR", joinCode: null });
  });
  it("leaves nothing behind when the email is taken", async () => {
    await expect(registerCompanyOwner({ name: "Dup", email: email("olga"), password: pw, companyName: "Orphan Ltd" })).rejects.toBeInstanceOf(ConflictError);
    expect(await db.select().from(companies).where(eq(companies.name, "Orphan Ltd"))).toHaveLength(0);
  });
  it("validates company name, currency and password", async () => {
    await expect(registerCompanyOwner({ name: "X", email: email("x1"), password: pw, companyName: "A" })).rejects.toThrow();
    await expect(registerCompanyOwner({ name: "X", email: email("x2"), password: pw, companyName: "Okay Ltd", defaultCurrency: "EUU" })).rejects.toThrow();
    await expect(registerCompanyOwner({ name: "X", email: email("x3"), password: "short", companyName: "Okay Ltd" })).rejects.toThrow();
  });
  it("ignores any role a client tries to send", async () => {
    const r = await registerCompanyOwner({ name: "Sneaky", email: email("sneaky"), password: pw, companyName: "Sneaky Co", role: "WORKER" });
    created.users.push(r.userId); created.companies.push(r.companyId);
    expect((await requireMembership(r.userId, r.companyId)).role).toBe("OWNER");
    const uid = await plain("plainuser");
    expect(await db.select().from(memberships).where(eq(memberships.userId, uid))).toHaveLength(0); // plain sign-up grants no access
  });
});

describe("journey 2a: employee with an invitation", () => {
  let co: { userId: string; companyId: string };
  beforeAll(async () => { co = await owner("boss"); });

  it("previews only company name, role and email, and only while valid", async () => {
    const { token } = await createInvitation(co.userId, co.companyId, { email: email("newguy"), role: "WORKER" });
    expect(await getInvitationPreview(token)).toEqual({ companyName: "Co boss", role: "WORKER", email: email("newguy") });
    expect(await getInvitationPreview("not-a-token")).toBeNull();
  });
  it("creates the account with the invited email and role, in one step", async () => {
    const { token } = await createInvitation(co.userId, co.companyId, { email: email("worker1"), role: "SUPERVISOR" });
    const r = await registerWithInvitation(token, { name: "Worker One", password: pw, email: "attacker@evil.test", role: "OWNER" });
    created.users.push(r.userId);
    expect(r.email).toBe(email("worker1"));
    expect((await requireMembership(r.userId, co.companyId)).role).toBe("SUPERVISOR");
    expect(await getInvitationPreview(token)).toBeNull(); // single use
    await expect(registerWithInvitation(token, { name: "Again", password: pw })).rejects.toBeInstanceOf(InvalidInvitationError);
  });
  it("rejects expired invitations", async () => {
    const { token } = await createInvitation(co.userId, co.companyId, { email: email("late"), role: "WORKER" });
    const { sql } = await import("drizzle-orm");
    await db.execute(sql`update invitations set expires_at = now() - interval '1 second' where email = ${email("late")}`);
    await expect(registerWithInvitation(token, { name: "Late", password: pw })).rejects.toBeInstanceOf(InvalidInvitationError);
    expect(await getInvitationPreview(token)).toBeNull();
  });
  it("does not burn the invitation when the email already has an account", async () => {
    const existing = await plain("existing");
    const { token } = await createInvitation(co.userId, co.companyId, { email: email("existing"), role: "WORKER" });
    await expect(registerWithInvitation(token, { name: "Existing", password: pw })).rejects.toBeInstanceOf(ConflictError);
    expect(await getInvitationPreview(token)).not.toBeNull();
    expect(existing).toBeTruthy();
  });
});

describe("join codes", () => {
  let co: { userId: string; companyId: string }, mgrId: string, workerId: string;
  beforeAll(async () => {
    co = await owner("codeowner");
    mgrId = await plain("codemgr"); workerId = await plain("codeworker");
    const a = await createInvitation(co.userId, co.companyId, { email: email("codemgr"), role: "MANAGER" });
    const b = await createInvitation(co.userId, co.companyId, { email: email("codeworker"), role: "WORKER" });
    const { acceptInvitation } = await import("@/server/services/members");
    await acceptInvitation(mgrId, a.token); await acceptInvitation(workerId, b.token);
  });

  it("generates readable codes from an unambiguous alphabet", () => {
    for (let i = 0; i < 200; i++) expect(generateJoinCode()).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(formatJoinCode("ABCD2345")).toBe("ABCD-2345");
    expect(normalizeJoinCode(" abcd-2345 ")).toBe("ABCD2345");
  });
  it("lets owners and managers manage the code; workers cannot even see it", async () => {
    expect(await getJoinCode(co.userId, co.companyId)).toBeNull();
    const code = (await setJoinCode(mgrId, co.companyId, "generate"))!;
    expect(await getJoinCode(co.userId, co.companyId)).toBe(code);
    await expect(setJoinCode(workerId, co.companyId, "generate")).rejects.toBeInstanceOf(ForbiddenError);
    await expect(getJoinCode(workerId, co.companyId)).rejects.toBeInstanceOf(ForbiddenError);
  });
  it("regenerating invalidates the old code; disabling stops all requests", async () => {
    const first = (await setJoinCode(co.userId, co.companyId, "generate"))!;
    const second = (await setJoinCode(co.userId, co.companyId, "generate"))!;
    expect(second).not.toBe(first);
    const seeker = await plain("seeker1");
    await expect(requestToJoin(seeker, first)).rejects.toBeInstanceOf(ValidationError);
    await setJoinCode(co.userId, co.companyId, "disable");
    await expect(requestToJoin(seeker, second)).rejects.toBeInstanceOf(ValidationError);
    expect(await getJoinCode(co.userId, co.companyId)).toBeNull();
  });
  it("outsiders cannot manage another company's code", async () => {
    const other = await owner("otherco");
    await expect(setJoinCode(other.userId, co.companyId, "generate")).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("join requests need approval", () => {
  let co: { userId: string; companyId: string }, other: { userId: string; companyId: string }, code: string;
  beforeAll(async () => {
    co = await owner("hiring"); other = await owner("rival");
    code = (await setJoinCode(co.userId, co.companyId, "generate"))!;
  });

  it("creates a pending request only; the code alone grants no access", async () => {
    const u = await plain("applicant");
    const r = await requestToJoin(u, `${code.slice(0, 4).toLowerCase()} - ${code.slice(4)}`); // sloppy typing is fine
    expect(r.companyName).toBe("Co hiring");
    await expect(requireMembership(u, co.companyId)).rejects.toBeInstanceOf(NotFoundError);
    expect((await listMyJoinRequests(u))[0]).toMatchObject({ status: "PENDING", companyName: "Co hiring" });
    expect((await requestToJoin(u, code)).requestId).toBe(r.requestId); // idempotent
    expect((await listPendingJoinRequests(co.userId, co.companyId)).map((x) => x.userId)).toContain(u);
  });
  it("gives the same error for malformed and unknown codes", async () => {
    const u = await plain("guesser");
    const a = await requestToJoin(u, "nope").catch((e) => e.message);
    const b = await requestToJoin(u, "ABCD2345").catch((e) => e.message);
    expect(a).toBe(b);
    expect(a).toContain("not recognised");
  });
  it("approval assigns the role the manager picks", async () => {
    const u = await plain("approved1");
    const { requestId } = await requestToJoin(u, code);
    await decideJoinRequest(co.userId, co.companyId, requestId, "approve", { role: "SUPERVISOR" });
    expect((await requireMembership(u, co.companyId)).role).toBe("SUPERVISOR");
    await expect(decideJoinRequest(co.userId, co.companyId, requestId, "approve")).rejects.toBeInstanceOf(ConflictError);
  });
  it("defaults to Field worker and refuses to hand out OWNER", async () => {
    const u = await plain("approved2");
    const { requestId } = await requestToJoin(u, code);
    await expect(decideJoinRequest(co.userId, co.companyId, requestId, "approve", { role: "OWNER" })).rejects.toThrow();
    await decideJoinRequest(co.userId, co.companyId, requestId, "approve");
    expect((await requireMembership(u, co.companyId)).role).toBe("WORKER");
  });
  it("rejection grants nothing", async () => {
    const u = await plain("rejected1");
    const { requestId } = await requestToJoin(u, code);
    await decideJoinRequest(co.userId, co.companyId, requestId, "reject");
    await expect(requireMembership(u, co.companyId)).rejects.toBeInstanceOf(NotFoundError);
    expect((await listMyJoinRequests(u))[0]!.status).toBe("REJECTED");
  });
  it("only owners and managers decide, and only inside their own company", async () => {
    const u = await plain("applicant2");
    const { requestId } = await requestToJoin(u, code);
    await expect(decideJoinRequest(u, co.companyId, requestId, "approve")).rejects.toBeInstanceOf(NotFoundError); // not a member
    await expect(decideJoinRequest(other.userId, other.companyId, requestId, "approve")).rejects.toBeInstanceOf(NotFoundError); // wrong company
    await expect(decideJoinRequest(other.userId, co.companyId, requestId, "approve")).rejects.toBeInstanceOf(NotFoundError);
    await expect(listPendingJoinRequests(other.userId, co.companyId)).rejects.toBeInstanceOf(NotFoundError);
    expect((await db.select().from(joinRequests).where(eq(joinRequests.id, requestId)))[0]!.status).toBe("PENDING");
  });
  it("lets a plain worker neither list nor decide", async () => {
    const w = await plain("wk");
    const { requestId } = await requestToJoin(w, code);
    await decideJoinRequest(co.userId, co.companyId, requestId, "approve");
    const u = await plain("applicant3");
    const r2 = await requestToJoin(u, code);
    await expect(listPendingJoinRequests(w, co.companyId)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(decideJoinRequest(w, co.companyId, r2.requestId, "approve")).rejects.toBeInstanceOf(ForbiddenError);
  });
  it("blocks members from re-requesting, but lets deactivated people come back via approval", async () => {
    const u = await plain("boomerang");
    const { requestId } = await requestToJoin(u, code);
    await decideJoinRequest(co.userId, co.companyId, requestId, "approve");
    await expect(requestToJoin(u, code)).rejects.toBeInstanceOf(ConflictError);
    await db.update(memberships).set({ status: "DEACTIVATED" }).where(eq(memberships.userId, u));
    const again = await requestToJoin(u, code);
    await decideJoinRequest(co.userId, co.companyId, again.requestId, "approve", { role: "WORKER" });
    expect((await requireMembership(u, co.companyId)).role).toBe("WORKER");
  });
  it("audits requests and decisions inside the company", async () => {
    const ev = await db.select().from(activityEvents).where(eq(activityEvents.companyId, co.companyId));
    const actions = ev.map((e) => e.action);
    expect(actions).toEqual(expect.arrayContaining(["company.join_code_changed", "member.join_requested", "member.join_approved", "member.join_rejected"]));
  });
});

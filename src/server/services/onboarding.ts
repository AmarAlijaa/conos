import { createHash, randomInt } from "node:crypto";
import bcrypt from "bcryptjs";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import { companies, invitations, joinRequests, memberships, users } from "@/db/schema";
import { ConflictError, InvalidInvitationError, NotFoundError, ValidationError } from "@/lib/errors";
import { decideJoinSchema, registerInvitedSchema, registerJoinSchema, registerOwnerSchema } from "@/lib/validation";
import { isUniqueViolation } from "../db-errors";
import { requireCapability } from "../tenant";
import { recordActivity } from "./activity";

const BCRYPT_COST = 12;
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

// Unambiguous characters only (no 0/O, 1/I): codes get read aloud and typed on phones.
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_RE = /^[A-HJ-NP-Z2-9]{8}$/;
export const normalizeJoinCode = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
export const formatJoinCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;
export function generateJoinCode(): string {
  return Array.from({ length: 8 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
}
const BAD_CODE = "That code was not recognised. Check it with your manager.";

/** Journey 1: company owner/manager. One transaction: account + workspace + OWNER membership, or nothing. */
export async function registerCompanyOwner(input: unknown) {
  const { name, email, password, companyName, defaultCurrency } = registerOwnerSchema.parse(input);
  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
  return db.transaction(async (tx) => {
    const [user] = await tx.insert(users).values({ name, email, passwordHash }).onConflictDoNothing().returning({ id: users.id });
    if (!user) throw new ConflictError("An account with this email already exists");
    const [company] = await tx.insert(companies).values({ name: companyName, defaultCurrency }).returning({ id: companies.id });
    if (!company) throw new Error("Company insert failed");
    await tx.insert(memberships).values({ companyId: company.id, userId: user.id, role: "OWNER" });
    await recordActivity(tx, { companyId: company.id, actorId: user.id, entityType: "company", entityId: company.id, action: "company.created" });
    return { userId: user.id, companyId: company.id };
  });
}

/** What an invitation link may reveal before sign-in: company name, role and the invited email. Nothing else. */
export async function getInvitationPreview(token: string) {
  const [row] = await db
    .select({ companyName: companies.name, role: invitations.role, email: invitations.email })
    .from(invitations)
    .innerJoin(companies, eq(companies.id, invitations.companyId))
    .where(and(eq(invitations.tokenHash, hashToken(token)), isNull(invitations.acceptedAt), gt(invitations.expiresAt, new Date())))
    .limit(1);
  return row ?? null;
}

/** Journey 2a: employee with an invitation. Just name + password; email and role are taken from the invitation. */
export async function registerWithInvitation(token: string, input: unknown) {
  const { name, password } = registerInvitedSchema.parse(input);
  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
  return db.transaction(async (tx) => {
    const [claimed] = await tx
      .update(invitations)
      .set({ acceptedAt: new Date() })
      .where(and(eq(invitations.tokenHash, hashToken(token)), isNull(invitations.acceptedAt), gt(invitations.expiresAt, new Date())))
      .returning();
    if (!claimed) throw new InvalidInvitationError();
    const [user] = await tx.insert(users).values({ name, email: claimed.email, passwordHash }).onConflictDoNothing().returning({ id: users.id, email: users.email });
    // Rolls the claim back too, so the link still works after signing in with the existing account.
    if (!user) throw new ConflictError("An account with this email already exists. Sign in to accept the invitation.");
    await tx.insert(memberships).values({ companyId: claimed.companyId, userId: user.id, role: claimed.role });
    await recordActivity(tx, { companyId: claimed.companyId, actorId: user.id, entityType: "membership", entityId: user.id, action: "member.joined", metadata: { role: claimed.role } });
    return { userId: user.id, email: user.email, companyId: claimed.companyId };
  });
}

export async function getJoinCode(actorId: string, companyId: string) {
  await requireCapability(actorId, companyId, "members:invite");
  const [c] = await db.select({ code: companies.joinCode }).from(companies).where(eq(companies.id, companyId));
  return c?.code ?? null;
}

export async function setJoinCode(actorId: string, companyId: string, mode: "generate" | "disable") {
  await requireCapability(actorId, companyId, "members:invite");
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = mode === "generate" ? generateJoinCode() : null;
    try {
      await db.transaction(async (tx) => {
        await tx.update(companies).set({ joinCode: code }).where(eq(companies.id, companyId));
        await recordActivity(tx, { companyId, actorId, entityType: "company", entityId: companyId, action: "company.join_code_changed", metadata: { enabled: code !== null } });
      });
      return code;
    } catch (e) {
      if (!isUniqueViolation(e)) throw e; // extremely rare code collision: try another
    }
  }
  throw new Error("Could not generate a unique join code");
}

/** Journey 2b: employee with a company code. Creates a pending request only; a manager must approve. */
export async function requestToJoin(userId: string, rawCode: string) {
  const code = normalizeJoinCode(rawCode);
  if (!CODE_RE.test(code)) throw new ValidationError(BAD_CODE);
  const [company] = await db.select({ id: companies.id, name: companies.name }).from(companies).where(eq(companies.joinCode, code)).limit(1);
  if (!company) throw new ValidationError(BAD_CODE);
  const [member] = await db
    .select({ id: memberships.id })
    .from(memberships)
    .where(and(eq(memberships.companyId, company.id), eq(memberships.userId, userId), eq(memberships.status, "ACTIVE")))
    .limit(1);
  if (member) throw new ConflictError("You are already part of this company");
  const [pending] = await db
    .select({ id: joinRequests.id })
    .from(joinRequests)
    .where(and(eq(joinRequests.companyId, company.id), eq(joinRequests.userId, userId), eq(joinRequests.status, "PENDING")))
    .limit(1);
  if (pending) return { requestId: pending.id, companyName: company.name };
  return db.transaction(async (tx) => {
    const [req] = await tx.insert(joinRequests).values({ companyId: company.id, userId }).returning({ id: joinRequests.id });
    if (!req) throw new Error("Join request insert failed");
    await recordActivity(tx, { companyId: company.id, actorId: userId, entityType: "membership", entityId: userId, action: "member.join_requested" });
    return { requestId: req.id, companyName: company.name };
  });
}

export async function listMyJoinRequests(userId: string) {
  return db
    .select({ id: joinRequests.id, status: joinRequests.status, createdAt: joinRequests.createdAt, companyName: companies.name })
    .from(joinRequests)
    .innerJoin(companies, eq(companies.id, joinRequests.companyId))
    .where(eq(joinRequests.userId, userId))
    .orderBy(desc(joinRequests.createdAt))
    .limit(10);
}

export async function listPendingJoinRequests(actorId: string, companyId: string) {
  await requireCapability(actorId, companyId, "members:invite");
  return db
    .select({ id: joinRequests.id, userId: users.id, name: users.name, email: users.email, createdAt: joinRequests.createdAt })
    .from(joinRequests)
    .innerJoin(users, eq(users.id, joinRequests.userId))
    .where(and(eq(joinRequests.companyId, companyId), eq(joinRequests.status, "PENDING")))
    .orderBy(joinRequests.createdAt);
}

export async function decideJoinRequest(actorId: string, companyId: string, requestId: string, decision: "approve" | "reject", input: unknown = {}) {
  await requireCapability(actorId, companyId, "members:invite");
  const { role } = decideJoinSchema.parse(input); // OWNER is not assignable here
  return db.transaction(async (tx) => {
    const [req] = await tx.select().from(joinRequests).where(and(eq(joinRequests.id, requestId), eq(joinRequests.companyId, companyId))).limit(1);
    if (!req) throw new NotFoundError();
    if (req.status !== "PENDING") throw new ConflictError("This request was already handled");
    const [claimed] = await tx
      .update(joinRequests)
      .set({ status: decision === "approve" ? "APPROVED" : "REJECTED", role: decision === "approve" ? role : null, decidedBy: actorId, decidedAt: new Date() })
      .where(and(eq(joinRequests.id, requestId), eq(joinRequests.companyId, companyId), eq(joinRequests.status, "PENDING")))
      .returning();
    if (!claimed) throw new ConflictError("This request was already handled");
    if (decision === "approve") {
      await tx
        .insert(memberships)
        .values({ companyId, userId: req.userId, role })
        .onConflictDoUpdate({ target: [memberships.companyId, memberships.userId], set: { role, status: "ACTIVE" } });
    }
    await recordActivity(tx, {
      companyId, actorId, entityType: "membership", entityId: req.userId,
      action: decision === "approve" ? "member.join_approved" : "member.join_rejected", metadata: decision === "approve" ? { role } : undefined,
    });
  });
}

/** Journey 2b, one step: create the account AND the pending join request. A bad code creates nothing. */
export async function registerAndRequestToJoin(input: unknown) {
  const { name, email, password, joinCode } = registerJoinSchema.parse(input);
  const code = normalizeJoinCode(joinCode);
  if (!CODE_RE.test(code)) throw new ValidationError(BAD_CODE);
  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
  return db.transaction(async (tx) => {
    const [company] = await tx.select({ id: companies.id, name: companies.name }).from(companies).where(eq(companies.joinCode, code)).limit(1);
    if (!company) throw new ValidationError(BAD_CODE);
    const [user] = await tx.insert(users).values({ name, email, passwordHash }).onConflictDoNothing().returning({ id: users.id });
    if (!user) throw new ConflictError("An account with this email already exists. Sign in, then enter the code.");
    await tx.insert(joinRequests).values({ companyId: company.id, userId: user.id });
    await recordActivity(tx, { companyId: company.id, actorId: user.id, entityType: "membership", entityId: user.id, action: "member.join_requested" });
    return { userId: user.id, companyName: company.name };
  });
}

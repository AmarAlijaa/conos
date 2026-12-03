import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import { invitations, memberships, users } from "@/db/schema";
import { ConflictError, ForbiddenError, InvalidInvitationError, NotFoundError } from "@/lib/errors";
import { inviteSchema } from "@/lib/validation";
import { requireCapability } from "../tenant";
import { recordActivity } from "./activity";

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function listMembers(actorId: string, companyId: string) {
  await requireCapability(actorId, companyId, "members:view");
  return db
    .select({ membershipId: memberships.id, userId: users.id, name: users.name, email: users.email, role: memberships.role, status: memberships.status })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(eq(memberships.companyId, companyId));
}

/** Returns the raw token exactly once; only its hash is stored. */
export async function createInvitation(actorId: string, companyId: string, input: unknown) {
  await requireCapability(actorId, companyId, "members:invite");
  const { email, role } = inviteSchema.parse(input); // OWNER is not invitable in the MVP.
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: memberships.id })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(and(eq(memberships.companyId, companyId), eq(users.email, email), eq(memberships.status, "ACTIVE")))
      .limit(1);
    if (existing) throw new ConflictError("This person is already a member");

    // Re-inviting replaces any pending invitation for the same email.
    await tx.delete(invitations).where(and(eq(invitations.companyId, companyId), eq(invitations.email, email), isNull(invitations.acceptedAt)));

    const token = randomBytes(32).toString("base64url");
    const [invitation] = await tx
      .insert(invitations)
      .values({ companyId, email, role, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + INVITE_TTL_MS), invitedBy: actorId })
      .returning({ id: invitations.id });
    if (!invitation) throw new Error("Invitation insert failed");
    await recordActivity(tx, { companyId, actorId, entityType: "invitation", entityId: invitation.id, action: "member.invited", metadata: { role } });
    return { token, expiresInDays: 7 };
  });
}

/** Single-use: the conditional UPDATE claims the token atomically. A wrong-email attempt does not consume it. */
export async function acceptInvitation(userId: string, rawToken: string) {
  const [user] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId)).limit(1);
  if (!user) throw new InvalidInvitationError();
  return db.transaction(async (tx) => {
    const [claimed] = await tx
      .update(invitations)
      .set({ acceptedAt: new Date() })
      .where(and(eq(invitations.tokenHash, hashToken(rawToken)), isNull(invitations.acceptedAt), gt(invitations.expiresAt, new Date()), eq(invitations.email, user.email)))
      .returning();
    if (!claimed) throw new InvalidInvitationError();
    await tx
      .insert(memberships)
      .values({ companyId: claimed.companyId, userId, role: claimed.role })
      .onConflictDoUpdate({ target: [memberships.companyId, memberships.userId], set: { role: claimed.role, status: "ACTIVE" } });
    await recordActivity(tx, { companyId: claimed.companyId, actorId: userId, entityType: "membership", entityId: userId, action: "member.joined", metadata: { role: claimed.role } });
    return claimed.companyId;
  });
}

export async function deactivateMember(actorId: string, companyId: string, targetUserId: string) {
  await requireCapability(actorId, companyId, "members:deactivate");
  if (actorId === targetUserId) throw new ForbiddenError();
  const [target] = await db.select().from(memberships).where(and(eq(memberships.companyId, companyId), eq(memberships.userId, targetUserId))).limit(1);
  if (!target) throw new NotFoundError();
  if (target.role === "OWNER") throw new ForbiddenError();
  await db.transaction(async (tx) => {
    await tx.update(memberships).set({ status: "DEACTIVATED" }).where(eq(memberships.id, target.id));
    await recordActivity(tx, { companyId, actorId, entityType: "membership", entityId: targetUserId, action: "member.deactivated" });
  });
}

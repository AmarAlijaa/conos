import { and, eq } from "drizzle-orm";
import { db, type Db, type Tx } from "@/db";
import { memberships } from "@/db/schema";
import { can, type Capability } from "@/lib/permissions";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { uuidSchema } from "@/lib/validation";

/**
 * Single gate for tenant access. Every service touching tenant-owned data must call this
 * with the *authenticated* user id before reading or writing. Non-members get NotFound,
 * so another company's ids are indistinguishable from nonexistent ones.
 */
export async function requireMembership(userId: string, companyId: string, executor: Db | Tx = db) {
  if (!uuidSchema.safeParse(companyId).success) throw new NotFoundError();
  const [membership] = await executor
    .select()
    .from(memberships)
    .where(and(eq(memberships.userId, userId), eq(memberships.companyId, companyId), eq(memberships.status, "ACTIVE")))
    .limit(1);
  if (!membership) throw new NotFoundError();
  return membership;
}

export async function requireCapability(
  userId: string, companyId: string, capability: Capability, executor: Db | Tx = db,
) {
  const membership = await requireMembership(userId, companyId, executor);
  if (!can(membership.role, capability)) throw new ForbiddenError();
  return membership;
}

/** Assignees and managers must be active members of the same company. */
export async function assertActiveMember(tx: Db | Tx, companyId: string, userId: string | undefined, message: string) {
  if (!userId) return;
  const [m] = await tx
    .select({ id: memberships.id })
    .from(memberships)
    .where(and(eq(memberships.companyId, companyId), eq(memberships.userId, userId), eq(memberships.status, "ACTIVE")))
    .limit(1);
  if (!m) throw new ValidationError(message);
}

import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import { passwordResets, users } from "@/db/schema";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { changePasswordSchema, emailSchema, newPasswordSchema, profileSchema, signInSchema, signUpSchema } from "@/lib/validation";
import { hashToken } from "./members";

const RESET_TTL_MS = 60 * 60 * 1000;

const BCRYPT_COST = 12;
// Compared against when the email is unknown, so response time doesn't reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", BCRYPT_COST);

export async function registerUser(input: unknown) {
  const { name, email, password } = signUpSchema.parse(input);
  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
  const [user] = await db.insert(users).values({ name, email, passwordHash }).onConflictDoNothing().returning({ id: users.id, email: users.email });
  if (!user) throw new ConflictError("An account with this email already exists");
  return user;
}

export async function verifyCredentials(input: unknown) {
  const parsed = signInSchema.safeParse(input);
  if (!parsed.success) return null;
  const [user] = await db.select().from(users).where(eq(users.email, parsed.data.email)).limit(1);
  const ok = await bcrypt.compare(parsed.data.password, user?.passwordHash ?? DUMMY_HASH);
  return user && ok ? { id: user.id, name: user.name, email: user.email } : null;
}

/**
 * Creates a single-use, 1-hour reset token (only its hash is stored). Returns null for unknown emails;
 * callers must respond identically either way so emails can't be enumerated.
 */
export async function createPasswordReset(email: unknown): Promise<{ token: string; email: string } | null> {
  const address = emailSchema.safeParse(email);
  if (!address.success) return null;
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, address.data)).limit(1);
  if (!user) return null;
  const token = randomBytes(32).toString("base64url");
  await db.transaction(async (tx) => {
    await tx.update(passwordResets).set({ usedAt: new Date() }).where(and(eq(passwordResets.userId, user.id), isNull(passwordResets.usedAt)));
    await tx.insert(passwordResets).values({ userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + RESET_TTL_MS) });
  });
  return { token, email: address.data };
}

export async function isResetTokenValid(rawToken: string): Promise<boolean> {
  const [row] = await db.select({ id: passwordResets.id }).from(passwordResets)
    .where(and(eq(passwordResets.tokenHash, hashToken(rawToken)), isNull(passwordResets.usedAt), gt(passwordResets.expiresAt, new Date()))).limit(1);
  return !!row;
}

/** Single-use: the conditional UPDATE claims the token atomically, then the password changes in the same transaction. */
export async function resetPassword(rawToken: string, newPassword: unknown) {
  const password = newPasswordSchema.parse(newPassword);
  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
  await db.transaction(async (tx) => {
    const [claimed] = await tx.update(passwordResets).set({ usedAt: new Date() })
      .where(and(eq(passwordResets.tokenHash, hashToken(rawToken)), isNull(passwordResets.usedAt), gt(passwordResets.expiresAt, new Date())))
      .returning({ userId: passwordResets.userId });
    if (!claimed) throw new ValidationError("This reset link is invalid or has expired. Request a new one.");
    await tx.update(users).set({ passwordHash }).where(eq(users.id, claimed.userId));
    await tx.update(passwordResets).set({ usedAt: new Date() }).where(and(eq(passwordResets.userId, claimed.userId), isNull(passwordResets.usedAt)));
  });
}

export async function getProfile(userId: string) {
  const [u] = await db.select({ id: users.id, name: users.name, email: users.email }).from(users).where(eq(users.id, userId)).limit(1);
  if (!u) throw new NotFoundError();
  return u;
}

export async function updateProfile(userId: string, input: unknown) {
  const { name } = profileSchema.parse(input);
  await db.update(users).set({ name }).where(eq(users.id, userId));
}

export async function changePassword(userId: string, input: unknown) {
  const { currentPassword, newPassword } = changePasswordSchema.parse(input);
  const [u] = await db.select({ hash: users.passwordHash }).from(users).where(eq(users.id, userId)).limit(1);
  if (!u || !(await bcrypt.compare(currentPassword, u.hash))) throw new ValidationError("Your current password is incorrect");
  if (currentPassword === newPassword) throw new ValidationError("Choose a password you haven't just used");
  await db.update(users).set({ passwordHash: await bcrypt.hash(newPassword, BCRYPT_COST) }).where(eq(users.id, userId));
}

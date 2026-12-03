"use server";

import { AuthError } from "next-auth";
import { signIn, signOut } from "@/auth";
import { AppError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { sendMail } from "@/lib/mailer";
import { forgotPasswordSchema, safeRedirect, signInSchema } from "@/lib/validation";
import { createPasswordReset, resetPassword } from "@/server/services/users";
import { redirect } from "next/navigation";

export type FormState = { error?: string; fieldErrors?: Record<string, string[] | undefined>; link?: string };

export async function signInAction(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = signInSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Enter a valid email and password" };
  try {
    await signIn("credentials", { ...parsed.data, redirectTo: safeRedirect(formData.get("redirectTo")) });
  } catch (e) {
    if (e instanceof AuthError) return { error: "Email or password is incorrect, or too many attempts. Try again shortly." };
    throw e; // redirect signals must propagate
  }
  return {};
}

export async function signOutAction() {
  await signOut({ redirectTo: "/sign-in" });
}

/** Always reports success so the response never reveals whether an email has an account. */
export async function forgotPasswordAction(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = forgotPasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
  try {
    rateLimit(`reset:${parsed.data.email}`, 5, 60 * 60 * 1000);
    const reset = await createPasswordReset(parsed.data.email);
    if (reset) {
      const origin = process.env.APP_URL ?? "http://localhost:3000";
      await sendMail({ to: reset.email, subject: "Reset your ConOS password", text: `Use this link within 1 hour to choose a new password:\n${origin}/reset-password/${reset.token}\n\nIf you didn't ask for this, ignore this email.` });
    }
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
  return { link: "sent" };
}

export async function resetPasswordAction(token: string, _: FormState, formData: FormData): Promise<FormState> {
  const password = formData.get("password");
  try {
    rateLimit(`reset-use:${token.slice(0, 16)}`, 10, 60 * 60 * 1000);
    await resetPassword(token, password);
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    if (e instanceof Error && e.name === "ZodError") return { fieldErrors: { password: ["Use at least 10 characters"] } };
    throw e;
  }
  redirect("/sign-in?reset=1");
}

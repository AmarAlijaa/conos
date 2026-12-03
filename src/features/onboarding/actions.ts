"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { signIn } from "@/auth";
import type { FormState } from "@/features/auth/actions";
import { AppError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { registerInvitedSchema, registerJoinSchema, registerOwnerSchema } from "@/lib/validation";
import { requireUserId } from "@/server/session";
import {
  decideJoinRequest, registerAndRequestToJoin, registerCompanyOwner, registerWithInvitation, requestToJoin, setJoinCode,
} from "@/server/services/onboarding";

const HOUR = 60 * 60 * 1000;

export async function registerOwnerAction(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = registerOwnerSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
  let companyId: string;
  try {
    rateLimit(`signup:${parsed.data.email}`, 5, HOUR);
    ({ companyId } = await registerCompanyOwner(parsed.data));
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
  await signIn("credentials", { email: parsed.data.email, password: parsed.data.password, redirectTo: `/c/${companyId}` });
  return {};
}

export async function registerInvitedAction(token: string, _: FormState, formData: FormData): Promise<FormState> {
  const parsed = registerInvitedSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
  let result: { email: string; companyId: string };
  try {
    rateLimit(`invitesignup:${token.slice(0, 12)}`, 10, HOUR);
    result = await registerWithInvitation(token, parsed.data);
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
  await signIn("credentials", { email: result.email, password: parsed.data.password, redirectTo: `/c/${result.companyId}` });
  return {};
}

export async function registerJoinAction(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = registerJoinSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
  try {
    rateLimit(`signup:${parsed.data.email}`, 5, HOUR);
    rateLimit(`codeguess:${parsed.data.email}`, 10, HOUR);
    await registerAndRequestToJoin(parsed.data);
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
  await signIn("credentials", { email: parsed.data.email, password: parsed.data.password, redirectTo: "/join/pending" });
  return {};
}

/** Signed-in user without a company enters a code. */
export async function joinWithCodeAction(_: FormState, formData: FormData): Promise<FormState> {
  const userId = await requireUserId();
  try {
    rateLimit(`codeguess:${userId}`, 10, 15 * 60 * 1000);
    await requestToJoin(userId, String(formData.get("joinCode") ?? ""));
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
  redirect("/join/pending");
}

export async function setJoinCodeAction(companyId: string, mode: "generate" | "disable"): Promise<FormState> {
  const userId = await requireUserId();
  try {
    await setJoinCode(userId, companyId, mode);
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
  revalidatePath(`/c/${companyId}/team`);
  return {};
}

export async function decideJoinAction(companyId: string, requestId: string, decision: "approve" | "reject", formData: FormData): Promise<void> {
  const userId = await requireUserId();
  try {
    await decideJoinRequest(userId, companyId, requestId, decision, { role: formData.get("role") ?? undefined });
  } catch (e) {
    if (!(e instanceof AppError)) throw e; // already handled / not found: just refresh the list
  }
  revalidatePath(`/c/${companyId}/team`);
}

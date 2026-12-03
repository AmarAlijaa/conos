"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/features/auth/actions";
import { AppError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { inviteSchema } from "@/lib/validation";
import { requireUserId } from "@/server/session";
import { acceptInvitation, createInvitation } from "@/server/services/members";

export async function inviteMemberAction(companyId: string, _: FormState, formData: FormData): Promise<FormState> {
  const userId = await requireUserId();
  const parsed = inviteSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
  try {
    rateLimit(`invite:${userId}`, 20, 60 * 60 * 1000);
    const { token } = await createInvitation(userId, companyId, parsed.data);
    revalidatePath(`/c/${companyId}/team`);
    const origin = process.env.APP_URL ?? "http://localhost:3000";
    return { link: `${origin}/invite/${token}` };
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
}

export async function acceptInvitationAction(token: string): Promise<FormState> {
  const userId = await requireUserId();
  let companyId: string;
  try {
    rateLimit(`accept:${userId}`, 10, 15 * 60 * 1000);
    companyId = await acceptInvitation(userId, token);
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
  redirect(`/c/${companyId}`);
}

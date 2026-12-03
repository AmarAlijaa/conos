"use server";

import { revalidatePath } from "next/cache";
import type { FormState } from "@/features/auth/actions";
import { AppError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { changePasswordSchema, companySettingsSchema, profileSchema } from "@/lib/validation";
import { requireUserId } from "@/server/session";
import { updateCompanySettings } from "@/server/services/companies";
import { changePassword, updateProfile } from "@/server/services/users";

async function run(fn: () => Promise<unknown>, path: string): Promise<FormState> {
  try {
    await fn();
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
  revalidatePath(path, "layout");
  return { link: "saved" };
}

export async function updateProfileAction(_: FormState, formData: FormData): Promise<FormState> {
  const userId = await requireUserId();
  const parsed = profileSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
  return run(() => updateProfile(userId, parsed.data), "/");
}

export async function changePasswordAction(_: FormState, formData: FormData): Promise<FormState> {
  const userId = await requireUserId();
  const parsed = changePasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
  return run(async () => { rateLimit(`pwchange:${userId}`, 5, 15 * 60 * 1000); await changePassword(userId, parsed.data); }, "/");
}

export async function updateCompanyAction(companyId: string, _: FormState, formData: FormData): Promise<FormState> {
  const userId = await requireUserId();
  const parsed = companySettingsSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
  return run(() => updateCompanySettings(userId, companyId, parsed.data), `/c/${companyId}`);
}

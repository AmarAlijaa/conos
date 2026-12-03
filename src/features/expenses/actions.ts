"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/features/auth/actions";
import { AppError } from "@/lib/errors";
import { expenseSchema, voidReasonSchema } from "@/lib/validation";
import { requireUserId } from "@/server/session";
import { createExpense, updateExpense, voidExpense } from "@/server/services/expenses";

export async function createExpenseAction(companyId: string, projectId: string, _: FormState, formData: FormData): Promise<FormState> {
  const userId = await requireUserId();
  const parsed = expenseSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
  try {
    await createExpense(userId, companyId, projectId, parsed.data);
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
  revalidatePath(`/c/${companyId}`, "layout");
  redirect(`/c/${companyId}/projects/${projectId}/expenses`);
}

export async function updateExpenseAction(companyId: string, expenseId: string, _: FormState, formData: FormData): Promise<FormState> {
  const userId = await requireUserId();
  const parsed = expenseSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
  try {
    await updateExpense(userId, companyId, expenseId, parsed.data);
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
  revalidatePath(`/c/${companyId}`, "layout");
  redirect(`/c/${companyId}/expenses/${expenseId}`);
}

export async function voidExpenseAction(companyId: string, expenseId: string, _: FormState, formData: FormData): Promise<FormState> {
  const userId = await requireUserId();
  const parsed = voidReasonSchema.safeParse(formData.get("reason"));
  if (!parsed.success) return { fieldErrors: { reason: parsed.error.flatten().formErrors } };
  try {
    await voidExpense(userId, companyId, expenseId, parsed.data);
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
  revalidatePath(`/c/${companyId}`, "layout");
  redirect(`/c/${companyId}/expenses/${expenseId}`);
}

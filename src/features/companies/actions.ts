"use server";

import { redirect } from "next/navigation";
import type { FormState } from "@/features/auth/actions";
import { requireUserId } from "@/server/session";
import { createCompany } from "@/server/services/companies";
import { createCompanySchema } from "@/lib/validation";

export async function createCompanyAction(_: FormState, formData: FormData): Promise<FormState> {
  const userId = await requireUserId();
  const parsed = createCompanySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
  const company = await createCompany(userId, parsed.data);
  redirect(`/c/${company.id}/overview`);
}

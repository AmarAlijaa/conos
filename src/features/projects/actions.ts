"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/features/auth/actions";
import { AppError } from "@/lib/errors";
import { projectSchema } from "@/lib/validation";
import { requireUserId } from "@/server/session";
import { archiveProject, createProject, restoreProject, updateProject } from "@/server/services/projects";

export async function createProjectAction(companyId: string, _: FormState, formData: FormData): Promise<FormState> {
  const userId = await requireUserId();
  const parsed = projectSchema.safeParse({ ...Object.fromEntries(formData), teamIds: formData.getAll("teamIds") });
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
  let id: string;
  try {
    id = (await createProject(userId, companyId, parsed.data)).id;
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
  revalidatePath(`/c/${companyId}/projects`);
  redirect(`/c/${companyId}/projects/${id}`);
}

export async function updateProjectAction(companyId: string, projectId: string, _: FormState, formData: FormData): Promise<FormState> {
  const userId = await requireUserId();
  const parsed = projectSchema.safeParse({ ...Object.fromEntries(formData), teamIds: formData.getAll("teamIds") });
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
  try {
    await updateProject(userId, companyId, projectId, parsed.data);
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
  revalidatePath(`/c/${companyId}/projects`, "layout");
  redirect(`/c/${companyId}/projects/${projectId}`);
}

export async function setArchivedAction(companyId: string, projectId: string, archive: boolean): Promise<FormState> {
  const userId = await requireUserId();
  try {
    await (archive ? archiveProject : restoreProject)(userId, companyId, projectId);
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
  revalidatePath(`/c/${companyId}/projects`, "layout");
  redirect(`/c/${companyId}/projects/${projectId}`);
}

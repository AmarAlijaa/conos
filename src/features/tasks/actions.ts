"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/features/auth/actions";
import { AppError } from "@/lib/errors";
import { commentSchema, taskSchema, taskStatusSchema } from "@/lib/validation";
import { requireUserId } from "@/server/session";
import { addComment, createTask, deleteTask, updateTask, updateTaskStatus } from "@/server/services/tasks";

export async function createTaskAction(companyId: string, projectId: string, _: FormState, formData: FormData): Promise<FormState> {
  const userId = await requireUserId();
  const parsed = taskSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
  let id: string;
  try {
    id = (await createTask(userId, companyId, projectId, parsed.data)).id;
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
  revalidatePath(`/c/${companyId}`, "layout");
  redirect(`/c/${companyId}/tasks/${id}`);
}

export async function updateTaskAction(companyId: string, taskId: string, _: FormState, formData: FormData): Promise<FormState> {
  const userId = await requireUserId();
  const parsed = taskSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
  try {
    await updateTask(userId, companyId, taskId, parsed.data);
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
  revalidatePath(`/c/${companyId}`, "layout");
  redirect(`/c/${companyId}/tasks/${taskId}`);
}

export async function setTaskStatusAction(companyId: string, taskId: string, status: string): Promise<FormState> {
  const userId = await requireUserId();
  const parsed = taskStatusSchema.safeParse(status);
  if (!parsed.success) return { error: "Choose a valid status" };
  try {
    await updateTaskStatus(userId, companyId, taskId, parsed.data);
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
  revalidatePath(`/c/${companyId}`, "layout");
  return {};
}

export async function deleteTaskAction(companyId: string, taskId: string, projectId: string): Promise<FormState> {
  const userId = await requireUserId();
  try {
    await deleteTask(userId, companyId, taskId);
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
  revalidatePath(`/c/${companyId}`, "layout");
  redirect(`/c/${companyId}/projects/${projectId}/tasks`);
}

export async function addCommentAction(companyId: string, taskId: string, _: FormState, formData: FormData): Promise<FormState> {
  const userId = await requireUserId();
  const parsed = commentSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
  try {
    await addComment(userId, companyId, taskId, parsed.data);
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
  revalidatePath(`/c/${companyId}/tasks/${taskId}`);
  return { link: "posted" }; // reuse FormState; "link" signals success to the form
}

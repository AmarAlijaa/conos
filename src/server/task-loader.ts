import { cache } from "react";
import { notFound } from "next/navigation";
import { NotFoundError } from "@/lib/errors";
import { getTask } from "./services/tasks";
import { requireUserId } from "./session";

export const loadTaskOr404 = cache(async (companyId: string, taskId: string) => {
  const userId = await requireUserId();
  try {
    return { userId, ...(await getTask(userId, companyId, taskId)) };
  } catch (e) {
    if (e instanceof NotFoundError) notFound();
    throw e;
  }
});

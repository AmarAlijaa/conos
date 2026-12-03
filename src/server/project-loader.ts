import { cache } from "react";
import { notFound } from "next/navigation";
import { NotFoundError } from "@/lib/errors";
import { getProject } from "./services/projects";
import { requireUserId } from "./session";

/** Per-request cached so layout and page share one query. Unknown or foreign ids render the 404 page. */
export const loadProjectOr404 = cache(async (companyId: string, projectId: string) => {
  const userId = await requireUserId();
  try {
    return { userId, ...(await getProject(userId, companyId, projectId)) };
  } catch (e) {
    if (e instanceof NotFoundError) notFound();
    throw e;
  }
});

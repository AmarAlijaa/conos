import type { Db, Tx } from "@/db";
import { activityEvents } from "@/db/schema";

export async function recordActivity(
  executor: Db | Tx,
  event: { companyId: string; actorId: string | null; entityType: string; entityId: string; action: string; metadata?: Record<string, unknown> },
) {
  await executor.insert(activityEvents).values(event);
}

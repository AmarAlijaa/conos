import { redirect } from "next/navigation";
import { requireUserId } from "@/server/session";
import { listUserCompanies } from "@/server/services/companies";
import { listMyJoinRequests } from "@/server/services/onboarding";

export default async function Home() {
  const userId = await requireUserId();
  const [first] = await listUserCompanies(userId);
  if (first) redirect(`/c/${first.id}`);
  const requests = await listMyJoinRequests(userId);
  redirect(requests.some((r) => r.status === "PENDING") ? "/join/pending" : "/onboarding");
}

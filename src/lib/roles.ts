import type { Role } from "@/db/schema";

export const ROLE_LABEL: Record<Role, string> = {
  OWNER: "Owner", MANAGER: "Manager", SUPERVISOR: "Site supervisor", WORKER: "Field worker",
};
export const ROLE_HINT: Record<Role, string> = {
  OWNER: "Full access, including company settings",
  MANAGER: "Runs all projects, people and costs",
  SUPERVISOR: "Leads their own sites and crew",
  WORKER: "Sees assigned work and reports progress",
};

export type IconName = "today" | "overview" | "projects" | "tasks" | "expenses" | "team" | "account";
/** `bottom` items appear in the phone tab bar (max 5); every item appears in the desktop sidebar. */
export type NavItem = { segment: string; label: string; icon: IconName; query?: string; bottom: boolean };

const I = (segment: string, label: string, icon: IconName, bottom = true, query?: string): NavItem => ({ segment, label, icon, bottom, query });

export function navFor(role: Role): NavItem[] {
  switch (role) {
    case "OWNER":
    case "MANAGER":
      return [I("overview", "Overview", "overview"), I("projects", "Projects", "projects"), I("tasks", "Tasks", "tasks"),
        I("expenses", "Expenses", "expenses"), I("team", "Team", "team")];
    case "SUPERVISOR":
      return [I("today", "Today", "today"), I("overview", "Overview", "overview"), I("projects", "Projects", "projects"),
        I("tasks", "Tasks", "tasks"), I("expenses", "Expenses", "expenses"), I("team", "Team", "team", false)];
    case "WORKER":
      return [I("today", "Today", "today"), I("tasks", "My tasks", "tasks", true, "assignee=me"), I("settings", "Account", "account")];
  }
}

/** Where each role lands first: workers and supervisors start with their own work. */
export function homeHref(role: Role, companyId: string): string {
  return `/c/${companyId}/${role === "OWNER" || role === "MANAGER" ? "overview" : "today"}`;
}

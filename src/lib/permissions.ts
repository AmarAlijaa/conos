import type { Role } from "@/db/schema";

export const CAPABILITIES = [
  "company:manage_settings",
  "members:view",
  "members:invite",
  "members:deactivate",
  "projects:view",
  "projects:create",
  "projects:edit_any",
  "projects:archive",
  "tasks:view",
  "expenses:view_all",
  "dashboard:view",
] as const;
export type Capability = (typeof CAPABILITIES)[number];

// Proposed matrix from blueprint section 8. "Configurable" items default to false until built.
const MATRIX: Record<Role, ReadonlySet<Capability>> = {
  OWNER: new Set(CAPABILITIES),
  MANAGER: new Set(CAPABILITIES),
  SUPERVISOR: new Set<Capability>(["members:view", "projects:view", "projects:create", "tasks:view", "dashboard:view"]),
  WORKER: new Set<Capability>(["members:view", "projects:view", "tasks:view"]),
};

export function can(role: Role, capability: Capability): boolean {
  return MATRIX[role].has(capability);
}

export const INVITABLE_ROLES = ["MANAGER", "SUPERVISOR", "WORKER"] as const satisfies readonly Role[];

/** Project managers may edit only projects they manage; Owner/Admin may edit any. */
export function canEditProject(role: Role, userId: string, project: { managerId: string | null }): boolean {
  return can(role, "projects:edit_any") || (role === "SUPERVISOR" && project.managerId === userId);
}

/** Creating, editing, reassigning and deleting tasks follows project edit rights. */
export const canManageTasks = canEditProject;

/** Managers can change any task's status; an assignee can change their own task's status. */
export function canChangeTaskStatus(role: Role, userId: string, project: { managerId: string | null }, task: { assigneeId: string | null }): boolean {
  return canManageTasks(role, userId, project) || task.assigneeId === userId;
}

/**
 * Expenses (blueprint: "Configurable", default restrictive). Owner/Admin: every project.
 * Project manager: only projects they manage. Member: none. View and manage rights are the same in M5.
 */
export function canAccessExpenses(role: Role, userId: string, project: { managerId: string | null }): boolean {
  return can(role, "expenses:view_all") || (role === "SUPERVISOR" && project.managerId === userId);
}

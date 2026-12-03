export const STATUS_LABEL = {
  PLANNED: "Planned", ACTIVE: "Active", ON_HOLD: "On hold", COMPLETED: "Completed", ARCHIVED: "Archived",
} as const;
export type StatusKey = keyof typeof STATUS_LABEL;
export const STATUS_STYLE: Record<StatusKey, string> = {
  PLANNED: "bg-slate-200 text-ink-soft",
  ACTIVE: "bg-signal/15 text-signal-dark",
  ON_HOLD: "bg-amber-100 text-amber-900",
  COMPLETED: "bg-steel/10 text-steel",
  ARCHIVED: "bg-slate-100 text-ink-faint",
};
import { TASK_STATUS_LABEL, type TaskStatusKey } from "@/features/tasks/labels";

const SIMPLE: Record<string, string> = {
  "project.created": "created the project",
  "project.updated": "updated the project",
  "project.archived": "archived the project",
  "project.restored": "restored the project",
  "project.team_updated": "changed the project team",
};

/** Human-readable activity line. Metadata is trusted structure written by our own services. */
export function describeActivity(action: string, metadata: unknown, entityName?: string | null): string {
  const m = (metadata ?? {}) as { title?: string; from?: TaskStatusKey; to?: TaskStatusKey };
  const t = m.title ? `“${m.title}”` : "a task";
  switch (action) {
    case "task.created": return `created task ${t}`;
    case "task.updated": return `updated task ${t}`;
    case "task.assigned": return `changed the assignee of ${t}`;
    case "task.status_changed": return `moved ${t} from ${m.from ? TASK_STATUS_LABEL[m.from] : "?"} to ${m.to ? TASK_STATUS_LABEL[m.to] : "?"}`;
    case "task.commented": return `commented on ${t}`;
    case "task.deleted": return `deleted task ${t}`;
    case "expense.created": return "recorded an expense";
    case "expense.updated": return "edited an expense";
    case "expense.voided": return "voided an expense";
    case "company.updated": return "updated the company settings";
    case "company.created": return "created the workspace";
    case "member.invited": return "invited a teammate";
    case "member.joined": return "joined the workspace";
    case "member.deactivated": return "deactivated a member";
    case "member.join_requested": return "asked to join with the company code";
    case "member.join_approved": return "approved a join request";
    case "member.join_rejected": return "declined a join request";
    case "company.join_code_changed": return "changed the company join code";
    default: {
      const base = SIMPLE[action];
      if (!base) return action;
      return entityName && action.startsWith("project.") ? `${base.replace("the project", "project")} “${entityName}”` : base;
    }
  }
}

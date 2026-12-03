export const TASK_STATUS_LABEL = { TODO: "To do", IN_PROGRESS: "In progress", BLOCKED: "Blocked", DONE: "Done" } as const;
export type TaskStatusKey = keyof typeof TASK_STATUS_LABEL;
export const TASK_STATUS_STYLE: Record<TaskStatusKey, string> = {
  TODO: "bg-slate-200 text-ink-soft",
  IN_PROGRESS: "bg-signal/15 text-signal-dark",
  BLOCKED: "bg-red-100 text-danger",
  DONE: "bg-steel/10 text-steel",
};
export const PRIORITY_LABEL = { LOW: "Low", NORMAL: "Normal", HIGH: "High", URGENT: "Urgent" } as const;
export type PriorityKey = keyof typeof PRIORITY_LABEL;
export const PRIORITY_STYLE: Record<PriorityKey, string> = {
  LOW: "text-ink-faint", NORMAL: "text-ink-soft", HIGH: "font-semibold text-amber-800", URGENT: "font-semibold text-danger",
};

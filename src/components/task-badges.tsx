import { PRIORITY_LABEL, PRIORITY_STYLE, TASK_STATUS_LABEL, TASK_STATUS_STYLE, type PriorityKey, type TaskStatusKey } from "@/features/tasks/labels";

export function TaskStatusBadge({ status }: { status: TaskStatusKey }) {
  return <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${TASK_STATUS_STYLE[status]}`}>{TASK_STATUS_LABEL[status]}</span>;
}
export function PriorityLabel({ priority }: { priority: PriorityKey }) {
  return <span className={`text-sm ${PRIORITY_STYLE[priority]}`}>{PRIORITY_LABEL[priority]}</span>;
}

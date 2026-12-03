import { STATUS_LABEL, STATUS_STYLE, type StatusKey } from "@/features/projects/labels";

export function StatusBadge({ status }: { status: StatusKey }) {
  return <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[status]}`}>{STATUS_LABEL[status]}</span>;
}

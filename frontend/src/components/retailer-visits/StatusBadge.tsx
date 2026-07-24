import { Badge } from "@/components/ui/badge";
import type { VisitStatus } from "@/types/retailerVisit";

const STATUS_LABELS: Record<VisitStatus, string> = {
  draft: "Draft",
  checked_in: "Checked In",
  in_progress: "In Progress",
  submitted: "Submitted",
  cancelled: "Cancelled",
};

const STATUS_TONES: Record<VisitStatus, "slate" | "green" | "amber" | "red" | "blue"> = {
  draft: "slate",
  checked_in: "blue",
  in_progress: "amber",
  submitted: "green",
  cancelled: "red",
};

export function StatusBadge({ status }: { status: VisitStatus }) {
  return <Badge tone={STATUS_TONES[status]}>{STATUS_LABELS[status]}</Badge>;
}

export function statusLabel(status: VisitStatus) {
  return STATUS_LABELS[status];
}

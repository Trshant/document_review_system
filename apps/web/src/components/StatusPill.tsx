import type { ReviewStatus } from "../api/types";

const LABELS: Record<ReviewStatus, string> = {
  pending: "Pending",
  in_review: "In review",
  flagged: "Flagged",
  cleared: "Cleared",
  escalated: "Escalated",
};

export function StatusPill({ status }: { status: ReviewStatus }) {
  return <span className={`pill ${status}`}>{LABELS[status]}</span>;
}

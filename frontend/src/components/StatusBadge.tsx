import { JobStatusType } from "../types/job";

interface StatusBadgeProps {
  status: JobStatusType;
}

export function StatusBadge({ status }: StatusBadgeProps) {
  return (
    <span
      className={`status-badge status-badge--${status.toLowerCase()}`}
      data-testid="job-status-badge"
    >
      {status}
    </span>
  );
}

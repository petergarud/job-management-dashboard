import { ChangeEvent } from "react";

import { JOB_STATUSES, Job, JobStatusType } from "../types/job";
import { formatTimestamp } from "../utils/formatDate";
import { StatusBadge } from "./StatusBadge";

interface JobRowProps {
  job: Job;
  isPending: boolean;
  onStatusChange: (jobId: number, statusType: JobStatusType) => Promise<boolean>;
  onDelete: (jobId: number) => Promise<boolean>;
  onViewHistory: (job: Job) => void;
}

export function JobRow({
  job,
  isPending,
  onStatusChange,
  onDelete,
  onViewHistory,
}: JobRowProps) {
  function handleStatusChange(event: ChangeEvent<HTMLSelectElement>) {
    const nextStatus = event.target.value as JobStatusType;
    void onStatusChange(job.id, nextStatus);
  }

  return (
    <li
      className={`job-row ${isPending ? "job-row--pending" : ""}`}
      data-testid={`job-row-${job.id}`}
    >
      <div className="job-row__info">
        <div className="job-row__header">
          <span className="job-row__name">{job.name}</span>
          <StatusBadge status={job.current_status} />
        </div>
        <div className="job-row__meta">
          <span>Created: {formatTimestamp(job.created_at)}</span>
          <span aria-hidden="true" className="job-row__dot">
            &middot;
          </span>
          <span>Updated: {formatTimestamp(job.updated_at)}</span>
        </div>
      </div>

      <div className="job-row__actions">
        <select
          className="select-input"
          aria-label={`Status for ${job.name}`}
          value={job.current_status}
          disabled={isPending}
          onChange={handleStatusChange}
        >
          {JOB_STATUSES.map((statusOption) => (
            <option key={statusOption} value={statusOption}>
              {statusOption}
            </option>
          ))}
        </select>

        <button
          type="button"
          className="btn btn--secondary"
          aria-label={`View history for ${job.name}`}
          disabled={isPending}
          onClick={() => onViewHistory(job)}
        >
          History
        </button>

        <button
          type="button"
          className="btn btn--danger"
          aria-label={`Delete ${job.name}`}
          disabled={isPending}
          onClick={() => void onDelete(job.id)}
        >
          {isPending ? "Working..." : "Delete"}
        </button>
      </div>
    </li>
  );
}

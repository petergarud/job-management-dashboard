import { Job, JobStatusType } from "../types/job";
import { JobRow } from "./JobRow";

interface JobListProps {
  jobs: Job[];
  isLoading: boolean;
  pendingJobIds: ReadonlySet<number>;
  onStatusChange: (jobId: number, statusType: JobStatusType) => Promise<boolean>;
  onDelete: (jobId: number) => Promise<boolean>;
  onViewHistory: (job: Job) => void;
}

export function JobList({
  jobs,
  isLoading,
  pendingJobIds,
  onStatusChange,
  onDelete,
  onViewHistory,
}: JobListProps) {
  return (
    <section className="card job-list-card" aria-labelledby="jobs-list-heading">
      <div className="job-list-card__header">
        <h2 id="jobs-list-heading" className="section-title">
          Jobs
        </h2>
        {!isLoading && (
          <span className="job-count" aria-live="polite">
            {jobs.length} {jobs.length === 1 ? "job" : "jobs"}
          </span>
        )}
      </div>

      {isLoading ? (
        <div className="state-message" role="status">
          Loading jobs...
        </div>
      ) : jobs.length === 0 ? (
        <div className="state-message state-message--empty">
          <p className="state-message__title">No jobs yet</p>
          <p className="state-message__subtitle">
            Create your first job above to start tracking its status.
          </p>
        </div>
      ) : (
        <ul className="job-list" aria-label="Job list">
          {jobs.map((job) => (
            <JobRow
              key={job.id}
              job={job}
              isPending={pendingJobIds.has(job.id)}
              onStatusChange={onStatusChange}
              onDelete={onDelete}
              onViewHistory={onViewHistory}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

import { useState } from "react";

import { JobForm } from "./components/JobForm";
import { JobList } from "./components/JobList";
import { StatusHistoryModal } from "./components/StatusHistoryModal";
import { useJobs } from "./hooks/useJobs";
import { Job } from "./types/job";
import "./App.css";

export function App() {
  const {
    jobs,
    isLoading,
    isCreating,
    pendingJobIds,
    error,
    dismissError,
    createJob,
    updateJobStatus,
    deleteJob,
  } = useJobs();

  const [historyJobId, setHistoryJobId] = useState<number | null>(null);

  const selectedHistoryJob: Job | null =
    historyJobId === null
      ? null
      : (jobs.find((job) => job.id === historyJobId) ?? null);

  async function handleDeleteJob(jobId: number): Promise<boolean> {
    const deleted = await deleteJob(jobId);
    if (deleted && historyJobId === jobId) {
      setHistoryJobId(null);
    }
    return deleted;
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <h1 className="app-header__title">Job Management Dashboard</h1>
        <p className="app-header__subtitle">
          Create computational jobs, track status transitions, and inspect full
          status history.
        </p>
      </header>

      <main className="app-main">
        {error && (
          <div className="error-banner" role="alert">
            <span>{error}</span>
            <button
              type="button"
              className="error-banner__dismiss"
              aria-label="Dismiss error"
              onClick={dismissError}
            >
              Dismiss
            </button>
          </div>
        )}

        <JobForm isCreating={isCreating} onCreateJob={createJob} />

        <JobList
          jobs={jobs}
          isLoading={isLoading}
          pendingJobIds={pendingJobIds}
          onStatusChange={updateJobStatus}
          onDelete={handleDeleteJob}
          onViewHistory={(job) => setHistoryJobId(job.id)}
        />
      </main>

      {selectedHistoryJob && (
        <StatusHistoryModal
          key={selectedHistoryJob.id}
          job={selectedHistoryJob}
          onClose={() => setHistoryJobId(null)}
        />
      )}
    </div>
  );
}

export default App;

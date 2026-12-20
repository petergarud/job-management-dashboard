import { useCallback, useEffect, useState } from "react";

import * as jobsApi from "../api/jobsApi";
import { Job, JobStatusType } from "../types/job";

interface UseJobsResult {
  jobs: Job[];
  isLoading: boolean;
  isCreating: boolean;
  pendingJobIds: ReadonlySet<number>;
  error: string | null;
  dismissError: () => void;
  createJob: (name: string) => Promise<boolean>;
  updateJobStatus: (
    jobId: number,
    statusType: JobStatusType,
  ) => Promise<boolean>;
  deleteJob: (jobId: number) => Promise<boolean>;
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}

export function useJobs(): UseJobsResult {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isCreating, setIsCreating] = useState<boolean>(false);
  const [pendingJobIds, setPendingJobIds] = useState<Set<number>>(
    () => new Set(),
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function load() {
      setIsLoading(true);
      setError(null);
      try {
        const data = await jobsApi.listJobs(controller.signal);
        if (active) {
          setJobs(data);
        }
      } catch (err) {
        if (active && !controller.signal.aborted) {
          setError(getErrorMessage(err, "Failed to load jobs."));
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    void load();

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  const dismissError = useCallback(() => {
    setError(null);
  }, []);

  const setJobPending = useCallback((jobId: number, pending: boolean) => {
    setPendingJobIds((prev) => {
      const next = new Set(prev);
      if (pending) {
        next.add(jobId);
      } else {
        next.delete(jobId);
      }
      return next;
    });
  }, []);

  const createJob = useCallback(async (name: string): Promise<boolean> => {
    setIsCreating(true);
    setError(null);
    try {
      const created = await jobsApi.createJob(name);
      setJobs((prev) => [created, ...prev]);
      return true;
    } catch (err) {
      setError(getErrorMessage(err, "Failed to create job."));
      return false;
    } finally {
      setIsCreating(false);
    }
  }, []);

  const updateJobStatus = useCallback(
    async (jobId: number, statusType: JobStatusType): Promise<boolean> => {
      setJobPending(jobId, true);
      setError(null);
      try {
        const updated = await jobsApi.updateJobStatus(jobId, statusType);
        setJobs((prev) =>
          prev.map((job) => (job.id === jobId ? updated : job)),
        );
        return true;
      } catch (err) {
        setError(getErrorMessage(err, "Failed to update job status."));
        return false;
      } finally {
        setJobPending(jobId, false);
      }
    },
    [setJobPending],
  );

  const deleteJob = useCallback(
    async (jobId: number): Promise<boolean> => {
      setJobPending(jobId, true);
      setError(null);
      try {
        await jobsApi.deleteJob(jobId);
        setJobs((prev) => prev.filter((job) => job.id !== jobId));
        return true;
      } catch (err) {
        setError(getErrorMessage(err, "Failed to delete job."));
        return false;
      } finally {
        setJobPending(jobId, false);
      }
    },
    [setJobPending],
  );

  return {
    jobs,
    isLoading,
    isCreating,
    pendingJobIds,
    error,
    dismissError,
    createJob,
    updateJobStatus,
    deleteJob,
  };
}

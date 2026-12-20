import { useEffect, useState } from "react";

import { getJobHistory } from "../api/jobsApi";
import { Job, JobStatusEntry } from "../types/job";
import { formatTimestamp } from "../utils/formatDate";
import { StatusBadge } from "./StatusBadge";

interface StatusHistoryModalProps {
  job: Job | null;
  onClose: () => void;
}

export function StatusHistoryModal({ job, onClose }: StatusHistoryModalProps) {
  const [entries, setEntries] = useState<JobStatusEntry[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!job) {
      return;
    }

    const controller = new AbortController();
    let active = true;

    async function fetchHistory(jobId: number) {
      setIsLoading(true);
      setError(null);
      try {
        const data = await getJobHistory(jobId, controller.signal);
        if (active) {
          setEntries(data);
        }
      } catch (err) {
        if (active && !controller.signal.aborted) {
          const message =
            err instanceof Error && err.message
              ? err.message
              : "Failed to load status history.";
          setError(message);
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    void fetchHistory(job.id);

    return () => {
      active = false;
      controller.abort();
    };
  }, [job?.id, job?.updated_at]);

  useEffect(() => {
    if (!job) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [job, onClose]);

  if (!job) {
    return null;
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="history-modal-title"
      >
        <div className="modal__header">
          <div>
            <h2 id="history-modal-title" className="modal__title">
              Status History: {job.name}
            </h2>
            <p className="modal__subtitle">Ordered newest first</p>
          </div>
          <button
            type="button"
            className="btn btn--secondary"
            aria-label="Close status history"
            onClick={onClose}
          >
            Close
          </button>
        </div>

        <div className="modal__body">
          {isLoading ? (
            <div className="state-message" role="status">
              Loading status history...
            </div>
          ) : error ? (
            <div className="error-banner" role="alert">
              <span>{error}</span>
            </div>
          ) : entries.length === 0 ? (
            <div className="state-message">No status entries recorded.</div>
          ) : (
            <ol className="history-list" aria-label="Status history entries">
              {entries.map((entry) => (
                <li key={entry.id} className="history-list__item">
                  <StatusBadge status={entry.status_type} />
                  <span className="history-list__timestamp">
                    {formatTimestamp(entry.timestamp)}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
}

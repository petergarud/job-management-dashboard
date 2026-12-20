export const JOB_STATUSES = [
  "PENDING",
  "RUNNING",
  "COMPLETED",
  "FAILED",
] as const;

export type JobStatusType = (typeof JOB_STATUSES)[number];

export interface Job {
  id: number;
  name: string;
  current_status: JobStatusType;
  created_at: string;
  updated_at: string;
}

export interface JobStatusEntry {
  id: number;
  status_type: JobStatusType;
  timestamp: string;
}

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

import { ApiError, Job, JobStatusEntry, JobStatusType } from "../types/job";

const API_BASE = "/api";

function extractErrorMessage(payload: unknown, fallback: string): string {
  if (typeof payload !== "object" || payload === null) {
    return fallback;
  }

  const record = payload as Record<string, unknown>;
  if (typeof record.detail === "string" && record.detail.trim().length > 0) {
    return record.detail;
  }

  for (const value of Object.values(record)) {
    if (Array.isArray(value) && typeof value[0] === "string") {
      return value[0];
    }
    if (typeof value === "string" && value.trim().length > 0) {
      return value;
    }
  }

  return fallback;
}

async function requestJson<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new ApiError(
      "Unable to reach the server. Please check your connection and try again.",
      0,
    );
  }

  if (!response.ok) {
    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    const fallback = `Request failed (${response.status})`;
    throw new ApiError(extractErrorMessage(payload, fallback), response.status);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export function listJobs(signal?: AbortSignal): Promise<Job[]> {
  return requestJson<Job[]>("/jobs/", { method: "GET", signal });
}

export function createJob(name: string): Promise<Job> {
  return requestJson<Job>("/jobs/", {
    method: "POST",
    body: JSON.stringify({ name }),
  });
}

export function updateJobStatus(
  jobId: number,
  statusType: JobStatusType,
): Promise<Job> {
  return requestJson<Job>(`/jobs/${jobId}/`, {
    method: "PATCH",
    body: JSON.stringify({ status_type: statusType }),
  });
}

export function deleteJob(jobId: number): Promise<void> {
  return requestJson<void>(`/jobs/${jobId}/`, {
    method: "DELETE",
  });
}

export function getJobHistory(
  jobId: number,
  signal?: AbortSignal,
): Promise<JobStatusEntry[]> {
  return requestJson<JobStatusEntry[]>(`/jobs/${jobId}/history/`, {
    method: "GET",
    signal,
  });
}

import { FormEvent, useState } from "react";

interface JobFormProps {
  isCreating: boolean;
  onCreateJob: (name: string) => Promise<boolean>;
}

export function JobForm({ isCreating, onCreateJob }: JobFormProps) {
  const [name, setName] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setValidationError("Job name is required.");
      return;
    }

    setValidationError(null);
    const created = await onCreateJob(trimmed);
    if (created) {
      setName("");
    }
  }

  return (
    <section className="card job-form-card" aria-labelledby="create-job-heading">
      <h2 id="create-job-heading" className="section-title">
        Create New Job
      </h2>
      <form className="job-form" onSubmit={(e) => void handleSubmit(e)} noValidate>
        <div className="job-form__field">
          <label htmlFor="job-name-input" className="job-form__label">
            Job Name
          </label>
          <div className="job-form__controls">
            <input
              id="job-name-input"
              type="text"
              className="text-input"
              placeholder="e.g. Fluid Dynamics Simulation"
              value={name}
              maxLength={255}
              disabled={isCreating}
              aria-invalid={validationError !== null}
              aria-describedby={validationError ? "job-name-error" : undefined}
              onChange={(event) => {
                setName(event.target.value);
                if (validationError) {
                  setValidationError(null);
                }
              }}
            />
            <button
              type="submit"
              className="btn btn--primary"
              disabled={isCreating}
            >
              {isCreating ? "Creating..." : "Create Job"}
            </button>
          </div>
          {validationError && (
            <p id="job-name-error" className="field-error" role="alert">
              {validationError}
            </p>
          )}
        </div>
      </form>
    </section>
  );
}

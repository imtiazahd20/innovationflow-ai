"use client";

import { useActionState, useState, useTransition } from "react";
import { PROGRAM_LIMITS, type ProgramField, type ProgramFormState } from "@/lib/programs/schema";
import type { SimpleState } from "./actions";

const input =
  "min-w-0 rounded-lg border-2 border-flow-ink bg-white px-3 py-2 text-sm text-flow-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-flow-ink aria-[invalid=true]:border-flow-red";
const primary =
  "rounded-lg border-2 border-flow-ink bg-flow-yellow px-4 py-2 text-sm font-black uppercase text-flow-ink shadow-[3px_3px_0_0_#0d0d0d] transition-colors hover:bg-flow-orange focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flow-ink disabled:cursor-not-allowed disabled:opacity-60";
const quiet =
  "rounded-lg border-2 border-flow-ink bg-white px-3 py-1.5 text-xs font-black uppercase text-flow-ink transition-colors hover:bg-flow-yellow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flow-ink disabled:cursor-not-allowed disabled:opacity-60";

type ProgramAction = (prev: ProgramFormState, formData: FormData) => Promise<ProgramFormState>;

function Field({
  id,
  label,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-flow-ink">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-sm text-red-700">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-sm text-zinc-700">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

// Create (with a workspace picker when there is a choice) or edit a programme.
export function ProgramForm({
  action,
  initialValues,
  workspaces,
  submitLabel,
}: {
  action: ProgramAction;
  initialValues?: Partial<Record<ProgramField, string>>;
  workspaces?: { id: string; name: string }[];
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, { values: initialValues });
  const values = state.values ?? {};
  const errors = state.fieldErrors ?? {};
  const describe = (f: ProgramField, hasHint = false) =>
    errors[f] ? `program-${f}-error` : hasHint ? `program-${f}-hint` : undefined;

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      {workspaces && workspaces.length > 1 ? (
        <Field id="program-org" label="Workspace">
          <select id="program-org" name="organization_id" className={input} defaultValue={workspaces[0].id}>
            {workspaces.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </Field>
      ) : workspaces && workspaces.length === 1 ? (
        <input type="hidden" name="organization_id" value={workspaces[0].id} />
      ) : null}

      <Field id="program-name" label="Name" error={errors.name} hint="For example: Innovation Week 2027">
        <input
          id="program-name"
          name="name"
          defaultValue={values.name ?? ""}
          maxLength={PROGRAM_LIMITS.name.max}
          required
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={describe("name", true)}
          className={input}
        />
      </Field>

      <Field id="program-description" label="Description (optional)" error={errors.description} hint="What the programme is for. Shown on its public page.">
        <textarea
          id="program-description"
          name="description"
          rows={3}
          defaultValue={values.description ?? ""}
          maxLength={PROGRAM_LIMITS.description.max}
          aria-invalid={errors.description ? true : undefined}
          aria-describedby={describe("description", true)}
          className={input}
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="program-starts" label="Starts (optional)" error={errors.starts_on}>
          <input
            id="program-starts"
            name="starts_on"
            type="date"
            defaultValue={values.starts_on ?? ""}
            aria-invalid={errors.starts_on ? true : undefined}
            aria-describedby={describe("starts_on")}
            className={input}
          />
        </Field>
        <Field id="program-ends" label="Ends (optional)" error={errors.ends_on}>
          <input
            id="program-ends"
            name="ends_on"
            type="date"
            defaultValue={values.ends_on ?? ""}
            aria-invalid={errors.ends_on ? true : undefined}
            aria-describedby={describe("ends_on")}
            className={input}
          />
        </Field>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={primary}>
          {pending ? "Saving…" : submitLabel}
        </button>
        {state.message ? (
          <p role="status" className="text-sm font-medium text-flow-ink">
            {state.message}
          </p>
        ) : null}
      </div>
      {state.error ? (
        <p role="alert" className="rounded-lg border-2 border-flow-ink bg-flow-red px-3 py-2 text-sm text-white">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}

// Picks one of the workspace's other challenges and puts it into this programme.
export function AddChallengeForm({
  action,
  options,
}: {
  action: (prev: SimpleState, formData: FormData) => Promise<SimpleState>;
  options: { id: string; title: string; note: string }[];
}) {
  const [state, formAction, pending] = useActionState(action, {});
  if (options.length === 0) {
    return <p className="text-sm text-zinc-800">Every challenge in this workspace is already in a programme.</p>;
  }
  return (
    <form action={formAction} className="flex flex-col gap-2">
      <label htmlFor="add-challenge" className="text-sm font-medium text-flow-ink">
        Add a challenge
      </label>
      <div className="flex flex-wrap gap-2">
        <select id="add-challenge" name="challenge_id" className={`${input} flex-1`} defaultValue="">
          <option value="" disabled>
            Choose a challenge…
          </option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.title} ({o.note})
            </option>
          ))}
        </select>
        <button type="submit" disabled={pending} className={primary}>
          {pending ? "Adding…" : "Add"}
        </button>
      </div>
      {state.error ? (
        <p role="alert" className="text-sm font-medium text-red-700">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}

// Takes one challenge out of the programme. The challenge itself is kept.
export function RemoveChallengeButton({ action, title }: { action: () => Promise<SimpleState>; title: string }) {
  const [error, setError] = useState<string | undefined>();
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={pending}
        aria-label={`Remove ${title} from this programme`}
        onClick={() =>
          startTransition(async () => {
            const result = await action();
            setError(result?.error);
          })
        }
        className={quiet}
      >
        {pending ? "Removing…" : "Remove"}
      </button>
      {error ? (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}

// Deleting a programme can't be undone, so the first click only asks. Its challenges stay.
export function DeleteProgramButton({ action }: { action: () => Promise<SimpleState> }) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [pending, startTransition] = useTransition();

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="rounded-lg border-2 border-flow-ink bg-white px-4 py-2 text-sm font-medium text-red-700 transition-colors hover:bg-flow-red hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flow-ink"
      >
        Delete programme
      </button>
    );
  }
  return (
    <div role="alertdialog" aria-label="Confirm delete" className="flex flex-col gap-3 rounded-lg border-2 border-flow-ink bg-flow-yellow p-4">
      <p className="text-sm font-medium text-flow-ink">
        Delete this programme? Its challenges are kept; they just won&apos;t be grouped any more. This can&apos;t be undone.
      </p>
      <div className="flex gap-3">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              // On success the action redirects, so we only get here on a problem.
              const result = await action();
              if (result?.error) setError(result.error);
            })
          }
          className="rounded-lg border-2 border-flow-ink bg-flow-red px-4 py-2 text-sm font-black uppercase text-white transition-colors hover:bg-flow-orange hover:text-flow-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flow-ink disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pending ? "Deleting…" : "Yes, delete it"}
        </button>
        <button
          type="button"
          onClick={() => setConfirming(false)}
          disabled={pending}
          className="rounded-lg border-2 border-flow-ink bg-white px-4 py-2 text-sm font-medium text-flow-ink hover:bg-flow-yellow disabled:opacity-60"
        >
          Keep it
        </button>
      </div>
      {error ? (
        <p role="alert" className="text-sm font-bold text-flow-ink">
          {error}
        </p>
      ) : null}
    </div>
  );
}

"use client";

import { useState, useTransition } from "react";
import {
  CHALLENGE_STATUSES,
  STATUS_ACTIONS,
  STATUS_BADGE,
  STATUS_HINTS,
  STATUS_LABELS,
  isPublicStatus,
  type ChallengeStatus,
} from "@/lib/challenges/status";
import type { StatusState } from "./actions";

const button =
  "rounded-lg border-2 border-flow-ink px-4 py-2 text-sm font-black uppercase text-flow-ink transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flow-ink disabled:cursor-not-allowed disabled:opacity-60";

// Shows where the challenge is in its lifecycle, its share link while public, and lets an
// admin or organiser move it to any other status.
export function StatusPanel({
  status,
  shareUrl,
  action,
}: {
  status: ChallengeStatus;
  shareUrl: string;
  action: (target: ChallengeStatus) => Promise<StatusState>;
}) {
  const [error, setError] = useState<string | undefined>();
  const [copied, setCopied] = useState(false);
  const [pending, setPending] = useState<ChallengeStatus | null>(null);
  const [, startTransition] = useTransition();

  function change(target: ChallengeStatus) {
    setError(undefined);
    setPending(target);
    startTransition(async () => {
      const result = await action(target);
      if (result?.error) setError(result.error);
      setPending(null);
    });
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Couldn't copy automatically. Select the link and copy it yourself.");
    }
  }

  const others = CHALLENGE_STATUSES.filter((s) => s !== status);

  return (
    <section
      aria-labelledby="status-heading"
      className="flex flex-col gap-4 rounded-2xl border-4 border-flow-ink bg-white p-5 shadow-[6px_6px_0_0_#0d0d0d]"
    >
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="status-heading" className="font-display text-xl font-black uppercase text-flow-ink">
          Status
        </h2>
        <span className={`rounded-full border-2 border-flow-ink px-3 py-1 text-xs font-semibold ${STATUS_BADGE[status]}`}>
          {STATUS_LABELS[status]}
        </span>
      </div>
      <p className="text-sm text-zinc-800">{STATUS_HINTS[status]}</p>

      {isPublicStatus(status) ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-zinc-800">Anyone with this link can read the challenge. They can&apos;t edit it.</p>
          <div className="flex flex-wrap items-center gap-3">
            <input
              readOnly
              value={shareUrl}
              aria-label="Share link"
              onFocus={(e) => e.currentTarget.select()}
              className="min-w-0 flex-1 rounded-lg border-2 border-flow-ink bg-white px-3 py-2 text-sm text-flow-ink"
            />
            <button type="button" onClick={copy} className={`${button} bg-flow-yellow hover:bg-flow-orange`}>
              {copied ? "Copied!" : "Copy link"}
            </button>
          </div>
        </div>
      ) : null}

      <div className="flex flex-col gap-2 border-t-2 border-flow-ink/20 pt-4">
        <h3 className="text-sm font-black uppercase text-flow-ink">Move to</h3>
        <ul className="grid gap-2 sm:grid-cols-2">
          {others.map((s) => (
            <li key={s}>
              <button
                type="button"
                onClick={() => change(s)}
                disabled={pending !== null}
                aria-describedby={`status-hint-${s}`}
                className="flex h-full w-full flex-col items-start gap-1 rounded-xl border-2 border-flow-ink bg-white p-3 text-left transition-colors hover:bg-flow-yellow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flow-ink disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span className="text-sm font-black uppercase text-flow-ink">
                  {pending === s ? "Working…" : STATUS_ACTIONS[s]}
                </span>
                <span id={`status-hint-${s}`} className="text-xs text-zinc-800">
                  {STATUS_HINTS[s]}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      {error ? (
        <p role="alert" className="rounded-lg border-2 border-flow-ink bg-flow-red px-3 py-2 text-sm text-white">
          {error}
        </p>
      ) : null}
    </section>
  );
}

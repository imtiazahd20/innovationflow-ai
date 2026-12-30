"use client";

import { useState, useTransition } from "react";
import type { TeamRow, TeamStatus } from "@/lib/governance";
import { ORG_ROLES, ROLE_LABELS, type OrgRole } from "@/lib/orgs/roles";
import type { GovState } from "../actions";

type Actions = {
  setPaused: (userId: string, paused: boolean) => Promise<GovState>;
  addRole: (userId: string, role: string) => Promise<GovState>;
  removeRole: (userId: string, role: string) => Promise<GovState>;
  removePerson: (userId: string) => Promise<GovState>;
  cancelInvites: (ids: string[]) => Promise<GovState>;
};

const STATUS_STYLE: Record<TeamStatus, string> = {
  active: "bg-flow-green",
  paused: "bg-zinc-200",
  invited: "bg-flow-orange text-white",
};

const link =
  "text-sm font-black text-flow-blue hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flow-ink disabled:opacity-50";

export function TeamTable({ rows, canEdit, actions }: { rows: TeamRow[]; canEdit: boolean; actions: Actions }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-left text-sm">
        <caption className="sr-only">People in this workspace</caption>
        <thead>
          <tr className="border-b-4 border-flow-ink text-xs font-black uppercase text-zinc-700">
            <th scope="col" className="px-3 py-3">Person</th>
            <th scope="col" className="px-3 py-3">Roles</th>
            <th scope="col" className="px-3 py-3">Status</th>
            {canEdit ? <th scope="col" className="px-3 py-3 text-right">Actions</th> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <Row key={row.key} row={row} canEdit={canEdit} actions={actions} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Row({ row, canEdit, actions }: { row: TeamRow; canEdit: boolean; actions: Actions }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const run = (fn: () => Promise<GovState>) =>
    start(async () => {
      setError(null);
      const result = await fn();
      if (result.error) setError(result.error);
      setConfirming(false);
    });
  const editable = canEdit && row.user_id !== null && !row.you;
  const missing = ORG_ROLES.filter((r) => !row.roles.includes(r));

  return (
    <tr className="border-b-2 border-dashed border-flow-ink/20 align-top last:border-b-0">
      <td className="px-3 py-3">
        <p className="flex flex-wrap items-center gap-2 break-all font-black text-flow-ink">
          {row.email || "Unknown"}
          {row.you ? <span className="rounded-full border-2 border-flow-ink bg-flow-green px-2 text-xs">you</span> : null}
        </p>
        {error ? <p role="alert" className="mt-1 text-sm font-medium text-red-700">{error}</p> : null}
      </td>
      <td className="px-3 py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {row.roles.map((r) => (
            <span key={r} className="inline-flex items-center gap-1 rounded-full border-2 border-flow-ink bg-flow-yellow px-2 py-0.5 text-xs font-black text-flow-ink">
              {ROLE_LABELS[r]}
              {canEdit && row.user_id && row.roles.length > 1 ? (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => run(() => actions.removeRole(row.user_id!, r))}
                  aria-label={`Remove the ${ROLE_LABELS[r]} role from ${row.email}`}
                  className="rounded-full px-1 leading-none hover:bg-flow-red hover:text-white"
                >
                  ×
                </button>
              ) : null}
            </span>
          ))}
          {canEdit && row.user_id && missing.length > 0 ? (
            <select
              aria-label={`Add a role for ${row.email}`}
              disabled={pending}
              value=""
              onChange={(e) => {
                const role = e.target.value as OrgRole;
                if (role) run(() => actions.addRole(row.user_id!, role));
              }}
              className="rounded-lg border-2 border-flow-ink bg-white px-2 py-0.5 text-xs font-black text-flow-ink"
            >
              <option value="">+ Add role</option>
              {missing.map((r) => (
                <option key={r} value={r}>{ROLE_LABELS[r]}</option>
              ))}
            </select>
          ) : null}
        </div>
      </td>
      <td className="px-3 py-3">
        <span className={`rounded-full border-2 border-flow-ink px-2.5 py-0.5 text-xs font-black text-flow-ink ${STATUS_STYLE[row.status]}`}>
          {row.status}
        </span>
      </td>
      {canEdit ? (
        <td className="px-3 py-3">
          <div className="flex flex-wrap justify-end gap-3">
            {row.status === "invited" ? (
              <button type="button" disabled={pending} onClick={() => run(() => actions.cancelInvites(row.invite_ids))} className={link}>
                Cancel invitation
              </button>
            ) : null}
            {editable ? (
              <>
                <button type="button" disabled={pending} onClick={() => run(() => actions.setPaused(row.user_id!, row.status !== "paused"))} className={link}>
                  {row.status === "paused" ? "Resume" : "Pause"}
                </button>
                {confirming ? (
                  <>
                    <button type="button" disabled={pending} onClick={() => run(() => actions.removePerson(row.user_id!))} className={`${link} text-red-700`}>
                      Confirm remove
                    </button>
                    <button type="button" disabled={pending} onClick={() => setConfirming(false)} className={link}>Keep</button>
                  </>
                ) : (
                  <button type="button" disabled={pending} onClick={() => setConfirming(true)} className={`${link} text-red-700`} aria-label={`Remove ${row.email} from the workspace`}>
                    Remove
                  </button>
                )}
              </>
            ) : null}
          </div>
        </td>
      ) : null}
    </tr>
  );
}

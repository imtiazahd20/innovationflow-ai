import Link from "next/link";
import type { ReactNode } from "react";
import type { Workspace } from "@/lib/orgs/roles";
import type { GovernanceContext } from "./context";

// Building blocks shared by the Governance tabs.

export const card = "flex flex-col gap-4 rounded-2xl border-4 border-flow-ink bg-white p-5 shadow-[4px_4px_0_0_#0d0d0d]";

export function Card({ title, count, intro, children, id }: { title: string; count?: number; intro?: ReactNode; children: ReactNode; id: string }) {
  return (
    <section aria-labelledby={id} className={card}>
      <div className="flex flex-col gap-1">
        <h2 id={id} className="flex items-center gap-2 font-display text-xl font-black uppercase text-flow-ink">
          {title}
          {count !== undefined ? (
            <span className="rounded-full border-2 border-flow-ink bg-flow-yellow px-2 text-sm">{count}</span>
          ) : null}
        </h2>
        {intro ? <p className="text-sm text-zinc-800">{intro}</p> : null}
      </div>
      {children}
    </section>
  );
}

// Lets people in several workspaces choose which one they are governing.
export function WorkspacePicker({ workspaces, current, path }: { workspaces: Workspace[]; current: Workspace; path: string }) {
  if (workspaces.length < 2) {
    return <p className="text-sm font-semibold uppercase tracking-widest text-flow-red">{current.name}</p>;
  }
  return (
    <nav aria-label="Workspace" className="flex flex-wrap items-center gap-2">
      <span className="text-xs font-semibold uppercase text-zinc-700">Workspace:</span>
      {workspaces.map((w) => (
        <Link
          key={w.id}
          href={`${path}?org=${w.id}`}
          aria-current={w.id === current.id ? "page" : undefined}
          className={`rounded-lg border-2 border-flow-ink px-3 py-1 text-xs font-black uppercase ${
            w.id === current.id ? "bg-flow-ink text-white" : "bg-white text-flow-ink hover:bg-flow-yellow"
          }`}
        >
          {w.name}
        </Link>
      ))}
    </nav>
  );
}

// What to show when there is no workspace to govern (database missing, or access paused).
export function NotAvailable({ ctx }: { ctx: Exclude<GovernanceContext, { kind: "ok" }> }) {
  if (ctx.kind === "no-database") {
    return <p className="rounded-xl border-2 border-flow-ink bg-flow-yellow p-5 text-flow-ink">The database isn&apos;t connected yet.</p>;
  }
  return <PausedNotice paused={ctx.paused} />;
}

export function PausedNotice({ paused }: { paused: { id: string; name: string }[] }) {
  if (paused.length === 0) {
    return <p className="rounded-xl border-2 border-dashed border-flow-ink bg-white p-5 text-flow-ink">You&apos;re not in a workspace yet.</p>;
  }
  return (
    <p role="status" className="rounded-xl border-2 border-flow-ink bg-flow-yellow p-5 text-flow-ink">
      Your access to {paused.map((p) => p.name).join(", ")} is paused by an admin. Ask them to resume it.
    </p>
  );
}

export function ManagersOnly() {
  return (
    <section className="rounded-xl border-4 border-dashed border-flow-ink bg-white px-6 py-12 text-center">
      <h2 className="font-display text-lg font-black uppercase text-flow-ink">Admins and organisers only</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-zinc-800">Ask an admin of this workspace if you need to see this.</p>
    </section>
  );
}

export function ReadOnlyNote() {
  return <p className="text-sm text-zinc-700">Only admins can change these. You can see what&apos;s in force.</p>;
}

export function Toggle({ on }: { on: boolean }) {
  return (
    <span className={`rounded-full border-2 border-flow-ink px-2.5 py-0.5 text-xs font-black uppercase text-flow-ink ${on ? "bg-flow-green" : "bg-zinc-200"}`}>
      {on ? "On" : "Off"}
    </span>
  );
}

export function NotReady() {
  return (
    <p role="status" className="rounded-xl border-2 border-flow-ink bg-flow-yellow p-4 text-sm text-flow-ink">
      These settings will work once the Governance database change is applied. Until then the workspace keeps its usual behaviour.
    </p>
  );
}

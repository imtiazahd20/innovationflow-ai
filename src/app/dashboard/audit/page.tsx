import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  AUDIT_CATEGORIES,
  AUDIT_PAGE_SIZE,
  auditHref,
  categoryFilter,
  parseAuditQuery,
  type AuditEntry,
} from "@/lib/audit";
import { APP_NAME } from "@/lib/config";
import { canManageChallenges } from "@/lib/orgs/roles";
import { myWorkspaces } from "@/lib/orgs/server";
import { createClient } from "@/lib/supabase/server";
import { safeAppLink } from "@/lib/time";
import { LocalTime } from "./local-time";

export const metadata = { title: `Audit log · ${APP_NAME}` };

type SearchParams = Promise<{ org?: string; type?: string; page?: string }>;

const chip =
  "rounded-lg border-2 border-flow-ink px-3 py-1 text-xs font-black uppercase focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flow-ink";
const button =
  "rounded-lg border-2 border-flow-ink bg-white px-3 py-1.5 text-xs font-black uppercase text-flow-ink shadow-[3px_3px_0_0_#0d0d0d] hover:bg-flow-yellow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flow-ink";

export default function AuditLogPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-6 py-12">
      <Suspense fallback={<div className="h-64 animate-pulse rounded-xl border-2 border-flow-ink bg-flow-yellow" aria-hidden />}>
        <AuditContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function AuditContent({ searchParams }: { searchParams: SearchParams }) {
  const supabase = await createClient();
  if (!supabase) {
    return <p className="rounded-xl border-2 border-flow-ink bg-flow-yellow p-5 text-flow-ink">The database isn&apos;t connected yet.</p>;
  }
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) redirect("/login");

  const query = parseAuditQuery(await searchParams);

  // Admins and organisers can read a workspace's audit log; the database enforces this too.
  const workspaces = ((await myWorkspaces(supabase, userData.user.id)) ?? []).filter((w) => canManageChallenges(w.roles));
  if (workspaces.length === 0) {
    return (
      <section className="rounded-xl border-4 border-dashed border-flow-ink bg-white px-6 py-12 text-center">
        <h1 className="font-display text-2xl font-black uppercase text-flow-ink">Audit log</h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-zinc-800">
          Only a workspace&apos;s admins and organisers can see its audit log. Ask an admin of your workspace if you need it.
        </p>
      </section>
    );
  }
  const workspace = workspaces.find((w) => w.id === query.org) ?? workspaces[0];
  const type = query.category?.id ?? null;

  const from = (query.page - 1) * AUDIT_PAGE_SIZE;
  let request = supabase
    .from("activity_logs")
    .select("id, actor_label, action, summary, link, created_at", { count: "exact" })
    .eq("organization_id", workspace.id);
  if (query.category) {
    const filter = categoryFilter(query.category);
    request = filter.kind === "like" ? request.like("action", filter.pattern) : request.or(filter.expression);
  }
  const { data, count, error } = await request
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, from + AUDIT_PAGE_SIZE - 1);
  if (error) console.error("load audit log failed", error.code);
  const entries = (data ?? []) as AuditEntry[];
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE));
  const href = (q: { type?: string | null; page?: number; org?: string }) =>
    auditHref("/dashboard/audit", { org: q.org ?? workspace.id, type: q.type === undefined ? type : q.type, page: q.page });

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-widest text-flow-red">{workspace.name}</p>
          <h1 className="flex items-center gap-3 font-display text-3xl font-black uppercase tracking-tight text-flow-ink">
            Audit log
            <span className="rounded-full border-2 border-flow-ink bg-flow-yellow px-2.5 py-0.5 text-base" aria-label={`${total} entries`}>
              {total}
            </span>
          </h1>
          <p className="mt-1 text-sm text-zinc-800">Who did what, newest first. Recorded by the database, so entries can&apos;t be edited or removed.</p>
        </div>
        <a href={auditHref("/dashboard/audit/export", { org: workspace.id, type })} className={button} download>
          Export CSV
        </a>
      </header>

      {workspaces.length > 1 ? (
        <nav aria-label="Workspace" className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase text-zinc-700">Workspace:</span>
          {workspaces.map((w) => (
            <Link
              key={w.id}
              href={auditHref("/dashboard/audit", { org: w.id, type })}
              aria-current={w.id === workspace.id ? "page" : undefined}
              className={`${chip} ${w.id === workspace.id ? "bg-flow-ink text-white" : "bg-white text-flow-ink hover:bg-flow-yellow"}`}
            >
              {w.name}
            </Link>
          ))}
        </nav>
      ) : null}

      <nav aria-label="Filter by type" className="flex flex-wrap gap-2">
        {[{ id: null as string | null, label: "All" }, ...AUDIT_CATEGORIES].map((c) => {
          const active = c.id === type;
          return (
            <Link
              key={c.label}
              href={href({ type: c.id, page: 1 })}
              aria-current={active ? "page" : undefined}
              className={`${chip} ${active ? "bg-flow-yellow text-flow-ink shadow-[3px_3px_0_0_#0d0d0d]" : "bg-white text-flow-ink hover:bg-flow-yellow"}`}
            >
              {c.label}
            </Link>
          );
        })}
      </nav>

      {error ? (
        <p role="alert" className="rounded-lg border-2 border-flow-ink bg-flow-red px-4 py-3 text-sm text-white">
          We couldn&apos;t load the audit log. Reload the page to try again.
        </p>
      ) : entries.length === 0 ? (
        <section className="rounded-xl border-4 border-dashed border-flow-ink bg-white px-6 py-12 text-center">
          <h2 className="font-display text-lg font-black uppercase text-flow-ink">Nothing recorded yet</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-zinc-800">
            Challenges, ideas, programmes, invitations and role changes will appear here as they happen.
          </p>
        </section>
      ) : (
        <section className="overflow-x-auto rounded-2xl border-4 border-flow-ink bg-white shadow-[4px_4px_0_0_#0d0d0d]">
          <table className="w-full min-w-[720px] text-left text-sm">
            <caption className="sr-only">Audit log for {workspace.name}, newest first</caption>
            <thead>
              <tr className="border-b-4 border-flow-ink text-xs font-black uppercase text-zinc-700">
                <th scope="col" className="px-4 py-3">When</th>
                <th scope="col" className="px-4 py-3">Who</th>
                <th scope="col" className="px-4 py-3">What</th>
                <th scope="col" className="px-4 py-3">Details</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => {
                const link = safeAppLink(e.link);
                return (
                  <tr key={e.id} className="border-b-2 border-dashed border-flow-ink/20 align-top last:border-b-0">
                    <td className="px-4 py-3 text-flow-ink"><LocalTime iso={e.created_at} /></td>
                    <td className="max-w-[220px] break-words px-4 py-3 text-flow-ink">{e.actor_label || "Someone"}</td>
                    <td className="px-4 py-3">
                      <code className="whitespace-nowrap rounded-md border-2 border-flow-ink bg-flow-cream px-1.5 py-0.5 font-mono text-xs text-flow-ink">
                        {e.action}
                      </code>
                    </td>
                    <td className="break-words px-4 py-3 text-flow-ink">
                      {link ? <Link href={link} className="hover:underline">{e.summary}</Link> : e.summary}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      {pages > 1 ? (
        <nav aria-label="Pages" className="flex items-center justify-between gap-4 text-sm">
          {query.page > 1 ? <Link href={href({ page: query.page - 1 })} className={button}>← Newer</Link> : <span />}
          <span className="text-zinc-800">Page {Math.min(query.page, pages)} of {pages}</span>
          {query.page < pages ? <Link href={href({ page: query.page + 1 })} className={button}>Older →</Link> : <span />}
        </nav>
      ) : null}
    </>
  );
}

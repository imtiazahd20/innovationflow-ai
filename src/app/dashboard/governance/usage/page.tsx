import { Suspense } from "react";
import { APP_NAME } from "@/lib/config";
import { FEATURE_LABELS, summarizeUsage, usageWindowStart, type UsageRow } from "@/lib/governance";
import { governanceContext, loadSettings } from "../context";
import { Card, ManagersOnly, NotAvailable, NotReady, WorkspacePicker } from "../ui";

export const metadata = { title: `Usage & cost · ${APP_NAME}` };

const DAYS = 30;

type SearchParams = Promise<{ org?: string }>;

export default function UsagePage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-xl border-2 border-flow-ink bg-flow-yellow" aria-hidden />}>
      <UsageContent searchParams={searchParams} />
    </Suspense>
  );
}

async function UsageContent({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await governanceContext((await searchParams).org);
  if (ctx.kind !== "ok") return <NotAvailable ctx={ctx} />;
  const picker = <WorkspacePicker workspaces={ctx.workspaces} current={ctx.workspace} path="/dashboard/governance/usage" />;
  if (!ctx.manager) return <>{picker}<ManagersOnly /></>;

  const { settings } = await loadSettings(ctx.supabase, ctx.workspace.id);
  const { data, error } = await ctx.supabase
    .from("ai_usage")
    .select("user_id, feature, model, outcome, duration_ms, created_at")
    .eq("organization_id", ctx.workspace.id)
    .gte("created_at", usageWindowStart(DAYS))
    .order("created_at", { ascending: false })
    .limit(5000);
  if (error) console.error("load ai usage failed", error.code);
  const rows = (data ?? []) as UsageRow[];
  const s = summarizeUsage(rows, DAYS);
  const todayCount = s.byDay[s.byDay.length - 1]?.count ?? 0;
  const max = Math.max(1, ...s.byDay.map((d) => d.count));

  const { data: members } = await ctx.supabase.from("organization_members").select("user_id, email").eq("organization_id", ctx.workspace.id);
  const emailOf = (id: string | null) => members?.find((m) => m.user_id === id)?.email || "Former member";

  return (
    <>
      {picker}
      {error ? <NotReady /> : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={`AI requests, last ${DAYS} days`} value={String(s.total)} />
        <Stat label="Today" value={`${todayCount} of ${settings.ai_daily_limit}`} />
        <Stat label="Succeeded" value={s.total ? `${Math.round((s.ok / s.total) * 100)}%` : "–"} note={s.failed || s.refused ? `${s.failed} failed · ${s.refused} stopped by settings` : undefined} />
        <Stat label="Cost" value="$0.00" note="Google Gemini free tier" />
      </div>

      <Card id="daily-heading" title="Requests per day" intro={`The last ${DAYS} days (UTC).`}>
        {s.total === 0 ? (
          <p className="text-sm text-zinc-800">No AI requests yet. They appear here when someone drafts a plan or kit with AI.</p>
        ) : (
          <div>
            <div className="flex h-40 items-end gap-1" role="img" aria-label={`AI requests per day over the last ${DAYS} days; most in one day: ${max}`}>
              {s.byDay.map((d) => (
                <div key={d.day} className="flex h-full flex-1 flex-col justify-end" title={`${d.day}: ${d.count}`}>
                  <div className="rounded-t border-2 border-b-0 border-flow-ink bg-flow-yellow" style={{ height: `${Math.max(d.count ? 6 : 0, (d.count / max) * 100)}%` }} />
                </div>
              ))}
            </div>
            <div className="mt-1 flex justify-between border-t-2 border-flow-ink pt-1 text-xs text-zinc-700">
              <span>{s.byDay[0].day}</span>
              <span>Today</span>
            </div>
          </div>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Breakdown title="By feature" id="feature-heading" rows={s.byFeature.map((f) => ({ label: FEATURE_LABELS[f.feature] ?? f.feature, count: f.count }))} />
        <Breakdown title="By person" id="person-heading" rows={s.byPerson.map((p) => ({ label: emailOf(p.user_id), count: p.count }))} />
        <Breakdown title="By model" id="model-heading" rows={s.byModel.map((m) => ({ label: m.model, count: m.count }))} />
      </div>

      <p className="text-sm text-zinc-800">
        {s.avgSeconds !== null ? `A successful AI draft took ${s.avgSeconds} seconds on average. ` : ""}
        InnovationFlow AI runs on free tiers, so there is no bill. Higher limits and private data handling are on the roadmap as a paid option.
      </p>
    </>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-2xl border-4 border-flow-ink bg-white p-4 shadow-[4px_4px_0_0_#0d0d0d]">
      <p className="text-xs font-black uppercase text-zinc-700">{label}</p>
      <p className="mt-1 font-display text-2xl font-black text-flow-ink">{value}</p>
      {note ? <p className="mt-1 text-xs text-zinc-700">{note}</p> : null}
    </div>
  );
}

function Breakdown({ title, id, rows }: { title: string; id: string; rows: { label: string; count: number }[] }) {
  return (
    <Card id={id} title={title}>
      {rows.length === 0 ? (
        <p className="text-sm text-zinc-800">Nothing yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.slice(0, 8).map((r) => (
            <li key={r.label} className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 break-all text-flow-ink">{r.label}</span>
              <span className="font-black text-flow-ink">{r.count}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

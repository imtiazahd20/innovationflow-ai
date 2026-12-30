import { Suspense } from "react";
import { BACKUP_MODEL, isGeminiConfigured, modelsFor } from "@/lib/ai/gemini";
import { APP_NAME } from "@/lib/config";
import { AI_MODEL_LABELS } from "@/lib/governance";
import { saveSettings } from "../actions";
import { governanceContext, loadSettings } from "../context";
import { AiSettingsForm } from "../forms";
import { Card, NotAvailable, NotReady, ReadOnlyNote, Toggle, WorkspacePicker } from "../ui";

export const metadata = { title: `AI settings · ${APP_NAME}` };

type SearchParams = Promise<{ org?: string }>;

export default function AiSettingsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-xl border-2 border-flow-ink bg-flow-yellow" aria-hidden />}>
      <AiContent searchParams={searchParams} />
    </Suspense>
  );
}

async function AiContent({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await governanceContext((await searchParams).org);
  if (ctx.kind !== "ok") return <NotAvailable ctx={ctx} />;
  const { settings, ready } = await loadSettings(ctx.supabase, ctx.workspace.id);
  const connected = isGeminiConfigured();
  const models = modelsFor(settings.ai_model);

  let today: { used_today: number; limit: number } | null = null;
  if (ctx.manager && ready) {
    const { data } = await ctx.supabase.rpc("ai_preflight", { p_org: ctx.workspace.id });
    if (data && typeof data === "object" && "used_today" in data) today = data as { used_today: number; limit: number };
  }

  return (
    <>
      <WorkspacePicker workspaces={ctx.workspaces} current={ctx.workspace} path="/dashboard/governance/ai" />
      {!ready ? <NotReady /> : null}

      <div className="grid gap-4 md:grid-cols-3">
        <Status label="AI service" value={connected ? "Connected" : "Not set up"} good={connected} note={connected ? "Google Gemini, free tier" : "The site owner needs to add the Gemini key on Vercel."} />
        <Status label="In use here" value={settings.ai_enabled ? models.join(" → ") : "Switched off"} good={settings.ai_enabled} note={AI_MODEL_LABELS[settings.ai_model].label} />
        <Status
          label="Today"
          value={today ? `${today.used_today} of ${today.limit}` : `Limit ${settings.ai_daily_limit}`}
          good={!today || today.used_today < today.limit}
          note="AI requests, resets at midnight UTC"
        />
      </div>

      <Card id="ai-settings-heading" title="AI settings" intro="Applies to every AI button in this workspace: plan drafts, kit drafts and title ideas.">
        {ctx.admin && ready ? (
          <AiSettingsForm settings={settings} action={saveSettings.bind(null, ctx.workspace.id, "ai")} />
        ) : (
          <>
            <dl className="grid gap-3 sm:grid-cols-3">
              <div><dt className="text-xs font-black uppercase text-zinc-700">AI drafting</dt><dd className="mt-1"><Toggle on={settings.ai_enabled} /></dd></div>
              <div><dt className="text-xs font-black uppercase text-zinc-700">Model</dt><dd className="mt-1 font-black text-flow-ink">{AI_MODEL_LABELS[settings.ai_model].label}</dd></div>
              <div><dt className="text-xs font-black uppercase text-zinc-700">Daily limit</dt><dd className="mt-1 font-black text-flow-ink">{settings.ai_daily_limit}</dd></div>
            </dl>
            {!ctx.admin ? <ReadOnlyNote /> : null}
          </>
        )}
      </Card>

      <Card id="ai-data-heading" title="What the AI may see" intro="Being clear about data is part of governance.">
        <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm text-flow-ink">
          <li>Only the challenge being drafted: its title, problem, objectives, audience, format, deadline and brief.</li>
          <li>Never ideas, comments, scores, people&apos;s names or email addresses.</li>
          <li>Requests are sent from our server; the AI key never reaches anyone&apos;s browser.</li>
          <li>Google&apos;s free tier may use what is sent to improve its products. A paid plan with private data handling is on the roadmap.</li>
          <li>Nothing the AI writes is saved until a person checks it and presses Save.</li>
          <li>The usage log records who used AI, when and with which model, but not the text sent or received.</li>
        </ul>
        <p className="text-xs text-zinc-700">Light model: {BACKUP_MODEL}.</p>
      </Card>
    </>
  );
}

function Status({ label, value, note, good }: { label: string; value: string; note: string; good: boolean }) {
  return (
    <div className={`rounded-2xl border-4 border-flow-ink p-4 shadow-[4px_4px_0_0_#0d0d0d] ${good ? "bg-white" : "bg-flow-yellow"}`}>
      <p className="text-xs font-black uppercase text-zinc-700">{label}</p>
      <p className="mt-1 flex items-center gap-2 break-words font-display text-lg font-black text-flow-ink">
        <span aria-hidden className={`inline-block h-3 w-3 shrink-0 rounded-full border-2 border-flow-ink ${good ? "bg-flow-green" : "bg-flow-red"}`} />
        {value}
      </p>
      <p className="mt-1 text-sm text-zinc-800">{note}</p>
    </div>
  );
}

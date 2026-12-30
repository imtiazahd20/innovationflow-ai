import { Suspense } from "react";
import { APP_NAME } from "@/lib/config";
import { CONTROLS } from "@/lib/governance";
import { renameWorkspace, saveSettings } from "./actions";
import { governanceContext, loadSettings } from "./context";
import { ControlsForm, RenameForm } from "./forms";
import { Card, NotAvailable, NotReady, ReadOnlyNote, Toggle, WorkspacePicker } from "./ui";

export const metadata = { title: `Governance · ${APP_NAME}` };

type SearchParams = Promise<{ org?: string }>;

export default function ControlsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-xl border-2 border-flow-ink bg-flow-yellow" aria-hidden />}>
      <ControlsContent searchParams={searchParams} />
    </Suspense>
  );
}

async function ControlsContent({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await governanceContext((await searchParams).org);
  if (ctx.kind !== "ok") return <NotAvailable ctx={ctx} />;
  const { settings, ready } = await loadSettings(ctx.supabase, ctx.workspace.id);

  return (
    <>
      <WorkspacePicker workspaces={ctx.workspaces} current={ctx.workspace} path="/dashboard/governance" />
      {!ready ? <NotReady /> : null}

      <Card id="controls-heading" title="Controls" intro="Switches for the whole workspace. The database enforces them, so they can't be worked around from a browser.">
        {ctx.admin && ready ? (
          <ControlsForm settings={settings} action={saveSettings.bind(null, ctx.workspace.id, "controls")} />
        ) : (
          <>
            <ul className="flex flex-col">
              {CONTROLS.map((c) => (
                <li key={c.key} className="flex items-start justify-between gap-4 border-b-2 border-dashed border-flow-ink/20 py-3 last:border-b-0">
                  <div>
                    <p className="font-black text-flow-ink">{c.label}</p>
                    <p className="text-sm text-zinc-800">{settings[c.key] ? c.on : c.off}</p>
                  </div>
                  <Toggle on={settings[c.key]} />
                </li>
              ))}
            </ul>
            {!ctx.admin ? <ReadOnlyNote /> : null}
          </>
        )}
      </Card>

      {ctx.admin ? (
        <Card id="workspace-heading" title="Workspace" intro="The name everyone in this workspace sees.">
          <RenameForm name={ctx.workspace.name} action={renameWorkspace.bind(null, ctx.workspace.id)} />
        </Card>
      ) : null}
    </>
  );
}

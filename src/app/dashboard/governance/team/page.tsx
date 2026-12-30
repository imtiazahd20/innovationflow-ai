import { Suspense } from "react";
import { APP_NAME } from "@/lib/config";
import { buildTeam } from "@/lib/governance";
import { ORG_ROLES, ROLE_HINTS, ROLE_LABELS } from "@/lib/orgs/roles";
import { InviteForm } from "../../organizations/[id]/org-panels";
import { addRole, cancelInvites, invitePerson, removePerson, removeRole, setPaused } from "../actions";
import { governanceContext } from "../context";
import { Card, NotAvailable, WorkspacePicker } from "../ui";
import { TeamTable } from "./team-table";

export const metadata = { title: `Team & roles · ${APP_NAME}` };

type SearchParams = Promise<{ org?: string }>;

export default function TeamPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-xl border-2 border-flow-ink bg-flow-yellow" aria-hidden />}>
      <TeamContent searchParams={searchParams} />
    </Suspense>
  );
}

async function TeamContent({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await governanceContext((await searchParams).org);
  if (ctx.kind !== "ok") return <NotAvailable ctx={ctx} />;
  const orgId = ctx.workspace.id;

  const { data: memberRows, error: membersError } = await ctx.supabase
    .from("organization_members")
    .select("user_id, email, role")
    .eq("organization_id", orgId);
  if (membersError) console.error("load members failed", membersError.code);

  // The pause list only exists once the Governance database change is applied.
  const { data: pauseRows } = await ctx.supabase.from("organization_member_pauses").select("user_id").eq("organization_id", orgId);

  let inviteRows: { id: string; email: string; role: string }[] = [];
  if (ctx.admin) {
    const { data } = await ctx.supabase.from("organization_invites").select("id, email, role").eq("organization_id", orgId).order("created_at");
    inviteRows = data ?? [];
  }

  const rows = buildTeam(memberRows ?? [], (pauseRows ?? []).map((p) => p.user_id), inviteRows, ctx.userId);
  const people = rows.filter((r) => r.status !== "invited").length;

  return (
    <>
      <WorkspacePicker workspaces={ctx.workspaces} current={ctx.workspace} path="/dashboard/governance/team" />

      <section aria-label="What each role can do" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {ORG_ROLES.map((r) => (
          <div key={r} className="rounded-2xl border-4 border-flow-ink bg-white p-4">
            <p className="font-display font-black uppercase text-flow-ink">{ROLE_LABELS[r]}</p>
            <p className="mt-1 text-sm text-zinc-800">{ROLE_HINTS[r]}</p>
          </div>
        ))}
      </section>

      <Card
        id="people-heading"
        title="People in this workspace"
        count={people}
        intro={ctx.admin ? "Add or remove roles, pause access or remove people. Paused people keep their roles but can't open anything until you resume them." : "Only admins can change the team."}
      >
        <TeamTable
          rows={rows}
          canEdit={ctx.admin}
          actions={{
            setPaused: setPaused.bind(null, orgId),
            addRole: addRole.bind(null, orgId),
            removeRole: removeRole.bind(null, orgId),
            removePerson: removePerson.bind(null, orgId),
            cancelInvites: cancelInvites.bind(null, orgId),
          }}
        />
      </Card>

      {ctx.admin ? <InviteForm action={invitePerson.bind(null, orgId)} /> : null}
    </>
  );
}

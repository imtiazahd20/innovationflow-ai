import { redirect } from "next/navigation";
import { toSettings, type OrgSettings } from "@/lib/governance";
import { canManageChallenges, isAdmin, type OrgRole, type Workspace } from "@/lib/orgs/roles";
import { prepareWorkspaces } from "@/lib/orgs/server";
import { createClient } from "@/lib/supabase/server";

// Who is looking at Governance, and for which workspace. Every page under /dashboard/governance
// starts here. The database's rules still decide what each query returns.

type Supabase = NonNullable<Awaited<ReturnType<typeof createClient>>>;

export type GovernanceContext =
  | { kind: "no-database" }
  | { kind: "no-workspace"; paused: { id: string; name: string }[] }
  | {
      kind: "ok";
      supabase: Supabase;
      userId: string;
      workspaces: Workspace[];
      workspace: Workspace;
      roles: OrgRole[];
      admin: boolean;
      manager: boolean;
    };

export async function governanceContext(orgParam: string | undefined): Promise<GovernanceContext> {
  const supabase = await createClient();
  if (!supabase) return { kind: "no-database" };
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) redirect("/login");

  const workspaces = (await prepareWorkspaces(supabase, data.user.id)) ?? [];
  if (workspaces.length === 0) {
    const { data: paused } = await supabase.rpc("my_paused_workspaces");
    return { kind: "no-workspace", paused: (paused as { id: string; name: string }[] | null) ?? [] };
  }
  const workspace = workspaces.find((w) => w.id === orgParam) ?? workspaces.find((w) => isAdmin(w.roles)) ?? workspaces[0];
  return {
    kind: "ok",
    supabase,
    userId: data.user.id,
    workspaces,
    workspace,
    roles: workspace.roles,
    admin: isAdmin(workspace.roles),
    manager: canManageChallenges(workspace.roles),
  };
}

// The workspace's saved settings, or the defaults. `ready` is false until the Governance
// database change is applied, so the pages can say so instead of pretending to save.
export async function loadSettings(supabase: Supabase, orgId: string): Promise<{ settings: OrgSettings; ready: boolean }> {
  const { data, error } = await supabase
    .from("organization_settings")
    .select("public_pages, ideas_open, comments_open, ai_enabled, ai_model, ai_daily_limit, updated_at")
    .eq("organization_id", orgId)
    .maybeSingle();
  if (error) {
    console.error("load settings failed", error.code);
    return { settings: toSettings(null), ready: false };
  }
  return { settings: toSettings(data), ready: true };
}

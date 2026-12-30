import { NextResponse, type NextRequest } from "next/server";
import { AUDIT_EXPORT_LIMIT, auditCsv, categoryFilter, parseAuditQuery, type AuditEntry } from "@/lib/audit";
import { canManageChallenges } from "@/lib/orgs/roles";
import { myWorkspaces } from "@/lib/orgs/server";
import { createClient } from "@/lib/supabase/server";

// "Export CSV" on the audit log: the same entries as the page (same workspace and filter),
// newest first, up to AUDIT_EXPORT_LIMIT rows. The query runs as the signed-in person, so the
// database only returns workspaces where they are an admin or organiser.
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  if (!supabase) return new NextResponse("The database isn't connected.", { status: 503 });
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) return NextResponse.redirect(new URL("/login", request.url));

  const query = parseAuditQuery(Object.fromEntries(request.nextUrl.searchParams));
  const workspaces = ((await myWorkspaces(supabase, userData.user.id)) ?? []).filter((w) => canManageChallenges(w.roles));
  const workspace = workspaces.find((w) => w.id === query.org) ?? workspaces[0];
  if (!workspace) return new NextResponse("Only admins and organisers can export the audit log.", { status: 403 });

  let select = supabase
    .from("activity_logs")
    .select("id, actor_label, action, summary, link, created_at")
    .eq("organization_id", workspace.id);
  if (query.category) {
    const filter = categoryFilter(query.category);
    select = filter.kind === "like" ? select.like("action", filter.pattern) : select.or(filter.expression);
  }
  const { data, error } = await select
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(AUDIT_EXPORT_LIMIT);
  if (error) {
    console.error("export audit log failed", error.code);
    return new NextResponse("The audit log couldn't be exported. Try again.", { status: 500 });
  }

  const day = new Date().toISOString().slice(0, 10);
  const suffix = query.category ? `-${query.category.id}` : "";
  return new NextResponse(auditCsv((data ?? []) as AuditEntry[]), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="audit-log${suffix}-${day}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}

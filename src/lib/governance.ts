// Governance: who can do what in a workspace, what the AI may do, and a record of it all.
// Plain helpers shared by the Governance pages and their actions. The rules themselves live in
// the database (supabase/migrations/20261231*), so nothing here can grant access.

import { ORG_ROLES, isOrgRole, type OrgRole } from "@/lib/orgs/roles";

export type GovernanceTab = { id: string; label: string; href: string; managersOnly?: boolean };

export const GOVERNANCE_TABS: GovernanceTab[] = [
  { id: "controls", label: "Controls", href: "/dashboard/governance" },
  { id: "team", label: "Team & roles", href: "/dashboard/governance/team" },
  { id: "ai", label: "AI settings", href: "/dashboard/governance/ai" },
  { id: "usage", label: "Usage & cost", href: "/dashboard/governance/usage", managersOnly: true },
  { id: "audit", label: "Audit log", href: "/dashboard/governance/audit", managersOnly: true },
];

export function tabHref(tab: GovernanceTab, orgId: string | null): string {
  return orgId ? `${tab.href}?org=${orgId}` : tab.href;
}

// --- Settings (Controls and AI settings) ----------------------------------------------------------

export const AI_MODEL_CHOICES = ["auto", "main", "light"] as const;
export type AiModelChoice = (typeof AI_MODEL_CHOICES)[number];

export type OrgSettings = {
  public_pages: boolean;
  ideas_open: boolean;
  comments_open: boolean;
  ai_enabled: boolean;
  ai_model: AiModelChoice;
  ai_daily_limit: number;
  updated_at: string | null;
};

// Same defaults as the database: how the app behaved before Governance existed.
export const DEFAULT_SETTINGS: OrgSettings = {
  public_pages: true,
  ideas_open: true,
  comments_open: true,
  ai_enabled: true,
  ai_model: "auto",
  ai_daily_limit: 100,
  updated_at: null,
};

export const AI_DAILY_LIMIT_MAX = 10000;

// Reads a settings row (or nothing) into complete settings, falling back to the defaults.
export function toSettings(row: Partial<Record<keyof OrgSettings, unknown>> | null | undefined): OrgSettings {
  const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
  const model = AI_MODEL_CHOICES.find((m) => m === row?.ai_model) ?? DEFAULT_SETTINGS.ai_model;
  const limit = typeof row?.ai_daily_limit === "number" && Number.isInteger(row.ai_daily_limit) ? row.ai_daily_limit : DEFAULT_SETTINGS.ai_daily_limit;
  return {
    public_pages: bool(row?.public_pages, true),
    ideas_open: bool(row?.ideas_open, true),
    comments_open: bool(row?.comments_open, true),
    ai_enabled: bool(row?.ai_enabled, true),
    ai_model: model,
    ai_daily_limit: Math.min(Math.max(limit, 0), AI_DAILY_LIMIT_MAX),
    updated_at: typeof row?.updated_at === "string" ? row.updated_at : null,
  };
}

export type ControlKey = "public_pages" | "ideas_open" | "comments_open";

export const CONTROLS: { key: ControlKey; label: string; on: string; off: string }[] = [
  {
    key: "public_pages",
    label: "Public challenge pages",
    on: "Published challenges and programmes have a public page anyone with the link can open.",
    off: "Public pages show \"not found\". Your team still sees everything in the dashboard.",
  },
  {
    key: "ideas_open",
    label: "Accept new ideas",
    on: "People can submit ideas to open challenges.",
    off: "Idea forms are hidden and the database refuses new ideas, on every challenge in this workspace.",
  },
  {
    key: "comments_open",
    label: "Comments from participants",
    on: "People who submitted an idea can reply in its discussion.",
    off: "Only judges and organisers can comment. Participants can still read the discussion.",
  },
];

export const AI_MODEL_LABELS: Record<AiModelChoice, { label: string; hint: string }> = {
  auto: { label: "Automatic", hint: "The main model, switching to the light one when Google is busy. Best for most workspaces." },
  main: { label: "Main model only", hint: "Higher-quality drafts; fails instead of switching when Google is busy." },
  light: { label: "Light model only", hint: "Faster, with more generous free limits; drafts are a little simpler." },
};

// Reads the Controls / AI settings form. Checkboxes send "on" when ticked and nothing when not.
export function parseSettingsForm(form: FormData, section: "controls" | "ai"): { ok: true; changes: Record<string, unknown> } | { ok: false; error: string } {
  if (section === "controls") {
    return { ok: true, changes: Object.fromEntries(CONTROLS.map((c) => [c.key, form.get(c.key) === "on"])) };
  }
  const model = form.get("ai_model");
  if (!AI_MODEL_CHOICES.some((m) => m === model)) return { ok: false, error: "Choose an AI model." };
  const rawLimit = String(form.get("ai_daily_limit") ?? "").trim();
  const limit = Number(rawLimit);
  if (rawLimit === "" || !Number.isInteger(limit) || limit < 0 || limit > AI_DAILY_LIMIT_MAX) {
    return { ok: false, error: `The daily limit must be a whole number from 0 to ${AI_DAILY_LIMIT_MAX}.` };
  }
  return { ok: true, changes: { ai_enabled: form.get("ai_enabled") === "on", ai_model: model, ai_daily_limit: limit } };
}

// --- Team & roles -----------------------------------------------------------------------------------

export type TeamStatus = "active" | "paused" | "invited";

export type TeamRow = {
  key: string;
  user_id: string | null;
  invite_ids: string[];
  email: string;
  roles: OrgRole[];
  status: TeamStatus;
  you: boolean;
};

// One row per person (members) and per invited email (invitations), members first.
export function buildTeam(
  members: readonly { user_id: string; email: string; role: string }[],
  pausedUserIds: readonly string[],
  invites: readonly { id: string; email: string; role: string }[],
  meId: string,
): TeamRow[] {
  const order = (r: OrgRole) => ORG_ROLES.indexOf(r);
  const rows = new Map<string, TeamRow>();
  for (const m of members) {
    if (!isOrgRole(m.role)) continue;
    const row = rows.get(m.user_id) ?? {
      key: m.user_id,
      user_id: m.user_id,
      invite_ids: [],
      email: m.email,
      roles: [],
      status: pausedUserIds.includes(m.user_id) ? "paused" : "active",
      you: m.user_id === meId,
    };
    if (!row.roles.includes(m.role)) row.roles.push(m.role);
    if (!row.email && m.email) row.email = m.email;
    rows.set(m.user_id, row);
  }
  const invited = new Map<string, TeamRow>();
  for (const i of invites) {
    if (!isOrgRole(i.role)) continue;
    const row = invited.get(i.email) ?? { key: `invite:${i.email}`, user_id: null, invite_ids: [], email: i.email, roles: [], status: "invited", you: false };
    row.invite_ids.push(i.id);
    if (!row.roles.includes(i.role)) row.roles.push(i.role);
    invited.set(i.email, row);
  }
  const sortRoles = (r: TeamRow) => ({ ...r, roles: [...r.roles].sort((a, b) => order(a) - order(b)) });
  const people = [...rows.values()].map(sortRoles).sort(
    (a, b) => Number(b.you) - Number(a.you) || Number(b.roles.includes("admin")) - Number(a.roles.includes("admin")) || a.email.localeCompare(b.email),
  );
  return [...people, ...[...invited.values()].map(sortRoles).sort((a, b) => a.email.localeCompare(b.email))];
}

// Messages for the answers the team functions in the database give.
export const TEAM_RESULT_MESSAGES: Record<string, string> = {
  forbidden: "Only admins can change the team.",
  self: "You can't do that to yourself. Ask another admin.",
  "last-admin": "A workspace needs at least one active admin. Make someone else an admin first.",
  "not-member": "That person isn't in this workspace any more.",
  exists: "They already have that role.",
  "bad-role": "Choose a role.",
  "not-found": "That role was already removed.",
};

// --- Usage & cost -------------------------------------------------------------------------------------

export type UsageRow = { user_id: string | null; feature: string; model: string | null; outcome: string; duration_ms: number | null; created_at: string };

export type UsageSummary = {
  total: number;
  ok: number;
  failed: number;
  refused: number;
  avgSeconds: number | null;
  byDay: { day: string; count: number }[];
  byFeature: { feature: string; count: number }[];
  byPerson: { user_id: string | null; count: number }[];
  byModel: { model: string; count: number }[];
};

// Midnight UTC at the start of the `days`-day window that ends today.
export function usageWindowStart(days: number, now: Date = new Date()): string {
  const start = new Date(now.getTime() - (days - 1) * 86_400_000);
  start.setUTCHours(0, 0, 0, 0);
  return start.toISOString();
}

const REFUSED = new Set(["disabled", "limit", "not-configured"]);

// Summarises the last `days` days of AI usage (UTC days, oldest first, every day present).
export function summarizeUsage(rows: readonly UsageRow[], days: number, now: Date = new Date()): UsageSummary {
  const dayKey = (d: Date) => d.toISOString().slice(0, 10);
  const byDay = new Map<string, number>();
  for (let i = days - 1; i >= 0; i--) {
    byDay.set(dayKey(new Date(now.getTime() - i * 86_400_000)), 0);
  }
  const count = <K,>(m: Map<K, number>, k: K) => m.set(k, (m.get(k) ?? 0) + 1);
  const features = new Map<string, number>();
  const people = new Map<string | null, number>();
  const models = new Map<string, number>();
  let ok = 0;
  let refused = 0;
  let durations = 0;
  let timed = 0;
  for (const r of rows) {
    const k = r.created_at.slice(0, 10);
    if (byDay.has(k)) byDay.set(k, (byDay.get(k) ?? 0) + 1);
    count(features, r.feature);
    count(people, r.user_id);
    if (r.model) count(models, r.model);
    if (r.outcome === "ok") ok++;
    if (REFUSED.has(r.outcome)) refused++;
    if (r.outcome === "ok" && typeof r.duration_ms === "number") {
      durations += r.duration_ms;
      timed++;
    }
  }
  const sorted = <K,>(m: Map<K, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]);
  return {
    total: rows.length,
    ok,
    failed: rows.length - ok - refused,
    refused,
    avgSeconds: timed > 0 ? Math.round(durations / timed / 100) / 10 : null,
    byDay: [...byDay.entries()].map(([day, c]) => ({ day, count: c })),
    byFeature: sorted(features).map(([feature, c]) => ({ feature, count: c })),
    byPerson: sorted(people).map(([user_id, c]) => ({ user_id, count: c })),
    byModel: sorted(models).map(([model, c]) => ({ model, count: c })),
  };
}

export const FEATURE_LABELS: Record<string, string> = { plan: "Plan drafts", kit: "Kit drafts" };

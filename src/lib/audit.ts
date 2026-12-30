// The audit log: every important action in a workspace, read from activity_logs. Entries are
// written only by database triggers (see the activity migration), so the app just reads them.
// This file holds the plain helpers; the page and the CSV export use them.

export const AUDIT_PAGE_SIZE = 50;
// The CSV export stops here so one download can't pull an unbounded amount of data.
export const AUDIT_EXPORT_LIMIT = 5000;

export type AuditCategory = {
  id: string;
  label: string;
  // Actions are named "<area>.<verb>", for example challenge.created or invite.sent.
  prefixes: string[];
};

export const AUDIT_CATEGORIES: AuditCategory[] = [
  { id: "challenges", label: "Challenges", prefixes: ["challenge.", "plan."] },
  { id: "ideas", label: "Ideas", prefixes: ["idea."] },
  { id: "members", label: "Members", prefixes: ["member."] },
  { id: "invites", label: "Invitations", prefixes: ["invite."] },
  { id: "programmes", label: "Programmes", prefixes: ["program."] },
  { id: "settings", label: "Settings", prefixes: ["settings."] },
  { id: "sign-ins", label: "Sign-ins", prefixes: ["auth."] },
];

export type AuditEntry = {
  id: number;
  actor_label: string;
  action: string;
  summary: string;
  link: string | null;
  created_at: string;
};

export type AuditQuery = { org: string | null; category: AuditCategory | null; page: number };

// Reads ?org=, ?type= and ?page= from the address, ignoring anything unexpected.
export function parseAuditQuery(params: { org?: string; type?: string; page?: string }): AuditQuery {
  const org = typeof params.org === "string" && /^[0-9a-f-]{36}$/i.test(params.org) ? params.org : null;
  const category = AUDIT_CATEGORIES.find((c) => c.id === params.type) ?? null;
  const page = Number.parseInt(params.page ?? "", 10);
  return { org, category, page: Number.isFinite(page) && page > 1 ? Math.min(page, 1000) : 1 };
}

// The Supabase filter for a category: one LIKE, or an OR of several. Prefixes are fixed strings
// from AUDIT_CATEGORIES, never from the address, so nothing typed by a person reaches the query.
export function categoryFilter(category: AuditCategory): { kind: "like"; pattern: string } | { kind: "or"; expression: string } {
  if (category.prefixes.length === 1) return { kind: "like", pattern: `${category.prefixes[0]}%` };
  return { kind: "or", expression: category.prefixes.map((p) => `action.like.${p}%`).join(",") };
}

// Builds a link back to the audit page, keeping the chosen workspace and filter.
export function auditHref(base: string, q: { org?: string | null; type?: string | null; page?: number }): string {
  const params = new URLSearchParams();
  if (q.org) params.set("org", q.org);
  if (q.type) params.set("type", q.type);
  if (q.page && q.page > 1) params.set("page", String(q.page));
  const s = params.toString();
  return s ? `${base}?${s}` : base;
}

// "Dec 22, 03:27 PM" in the reader's time zone; the year is added when it isn't this year.
export function formatAuditTime(iso: string, timeZone?: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const year = (d: Date) => new Intl.DateTimeFormat("en-US", { year: "numeric", timeZone }).format(d);
  const sameYear = year(date) === year(now);
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone,
  }).format(date);
}

// One CSV cell. Quotes are doubled, and a cell that a spreadsheet would run as a formula
// (starting with = + - @ or a tab) gets a leading apostrophe so it stays plain text.
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function auditCsv(entries: readonly AuditEntry[]): string {
  const header = ["When (UTC)", "Who", "What", "Details", "Link"];
  const rows = entries.map((e) => [e.created_at, e.actor_label, e.action, e.summary, e.link ?? ""]);
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

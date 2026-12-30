import { describe, expect, it } from "vitest";
import { GOVERNANCE_TABS, buildTeam, parseSettingsForm, summarizeUsage, tabHref, toSettings, usageWindowStart, DEFAULT_SETTINGS } from "./governance";

const ORG = "3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90";

function form(entries: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.set(k, v);
  return f;
}

describe("Governance tabs", () => {
  it("keeps the chosen workspace when moving between tabs", () => {
    const team = GOVERNANCE_TABS.find((t) => t.id === "team")!;
    expect(tabHref(team, ORG)).toBe(`/dashboard/governance/team?org=${ORG}`);
    expect(tabHref(team, null)).toBe("/dashboard/governance/team");
  });

  it("limits usage and the audit log to admins and organisers", () => {
    expect(GOVERNANCE_TABS.filter((t) => t.managersOnly).map((t) => t.id)).toEqual(["usage", "audit"]);
  });
});

describe("toSettings", () => {
  it("uses the defaults when nothing is saved", () => {
    expect(toSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it("keeps saved values and ignores odd ones", () => {
    const s = toSettings({ ideas_open: false, ai_model: "light", ai_daily_limit: 25, public_pages: "no" });
    expect(s.ideas_open).toBe(false);
    expect(s.ai_model).toBe("light");
    expect(s.ai_daily_limit).toBe(25);
    expect(s.public_pages).toBe(true);
    expect(toSettings({ ai_model: "huge", ai_daily_limit: 2.5 }).ai_model).toBe("auto");
    expect(toSettings({ ai_daily_limit: 99999 }).ai_daily_limit).toBe(10000);
  });
});

describe("parseSettingsForm", () => {
  it("reads ticked and unticked switches for Controls", () => {
    const r = parseSettingsForm(form({ public_pages: "on" }), "controls");
    expect(r).toEqual({ ok: true, changes: { public_pages: true, ideas_open: false, comments_open: false } });
  });

  it("checks the AI model and daily limit", () => {
    expect(parseSettingsForm(form({ ai_enabled: "on", ai_model: "main", ai_daily_limit: "40" }), "ai")).toEqual({
      ok: true,
      changes: { ai_enabled: true, ai_model: "main", ai_daily_limit: 40 },
    });
    expect(parseSettingsForm(form({ ai_model: "huge", ai_daily_limit: "40" }), "ai").ok).toBe(false);
    expect(parseSettingsForm(form({ ai_model: "auto", ai_daily_limit: "-1" }), "ai").ok).toBe(false);
    expect(parseSettingsForm(form({ ai_model: "auto", ai_daily_limit: "1.5" }), "ai").ok).toBe(false);
    expect(parseSettingsForm(form({ ai_model: "auto", ai_daily_limit: "" }), "ai").ok).toBe(false);
  });
});

describe("buildTeam", () => {
  const me = "u-me";
  it("groups roles per person, marks paused people and lists invitations after members", () => {
    const rows = buildTeam(
      [
        { user_id: "u-b", email: "b@x.com", role: "judge" },
        { user_id: me, email: "me@x.com", role: "admin" },
        { user_id: "u-b", email: "b@x.com", role: "organiser" },
        { user_id: "u-a", email: "a@x.com", role: "admin" },
        { user_id: "u-z", email: "z@x.com", role: "nonsense" },
      ],
      ["u-b"],
      [
        { id: "i1", email: "new@x.com", role: "mentor" },
        { id: "i2", email: "new@x.com", role: "judge" },
      ],
      me,
    );
    expect(rows.map((r) => r.email)).toEqual(["me@x.com", "a@x.com", "b@x.com", "new@x.com"]);
    expect(rows[0]).toMatchObject({ you: true, status: "active", roles: ["admin"] });
    expect(rows[2]).toMatchObject({ status: "paused", roles: ["organiser", "judge"] });
    expect(rows[3]).toMatchObject({ status: "invited", user_id: null, invite_ids: ["i1", "i2"], roles: ["judge", "mentor"] });
  });
});

describe("summarizeUsage", () => {
  const now = new Date("2026-12-31T12:00:00Z");
  const row = (created_at: string, outcome: string, extra: Partial<{ feature: string; user_id: string | null; model: string | null; duration_ms: number }> = {}) => ({
    user_id: "u1",
    feature: "plan",
    model: outcome === "ok" ? "gemini-main" : null,
    duration_ms: 2000,
    outcome,
    created_at,
    ...extra,
  });

  it("counts outcomes, days, features, people and models", () => {
    const s = summarizeUsage(
      [
        row("2026-12-31T08:00:00Z", "ok"),
        row("2026-12-31T09:00:00Z", "ok", { feature: "kit", duration_ms: 4000 }),
        row("2026-12-30T09:00:00Z", "quota", { user_id: "u2" }),
        row("2026-12-29T09:00:00Z", "limit"),
        row("2026-11-01T09:00:00Z", "ok"),
      ],
      7,
      now,
    );
    expect(s.total).toBe(5);
    expect(s.ok).toBe(3);
    expect(s.refused).toBe(1);
    expect(s.failed).toBe(1);
    expect(s.avgSeconds).toBe(2.7);
    expect(s.byDay).toHaveLength(7);
    expect(s.byDay[6]).toEqual({ day: "2026-12-31", count: 2 });
    expect(s.byDay[5]).toEqual({ day: "2026-12-30", count: 1 });
    expect(s.byFeature[0]).toEqual({ feature: "plan", count: 4 });
    expect(s.byPerson[0]).toEqual({ user_id: "u1", count: 4 });
    expect(s.byModel).toEqual([{ model: "gemini-main", count: 3 }]);
  });

  it("starts the window at midnight UTC", () => {
    expect(usageWindowStart(30, now)).toBe("2026-12-02T00:00:00.000Z");
    expect(usageWindowStart(1, now)).toBe("2026-12-31T00:00:00.000Z");
  });

  it("copes with no usage", () => {
    const s = summarizeUsage([], 30, now);
    expect(s.total).toBe(0);
    expect(s.avgSeconds).toBeNull();
    expect(s.byDay.every((d) => d.count === 0)).toBe(true);
  });
});

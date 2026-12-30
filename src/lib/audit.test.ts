import { describe, expect, it } from "vitest";
import { AUDIT_CATEGORIES, auditCsv, auditHref, categoryFilter, csvCell, formatAuditTime, parseAuditQuery } from "./audit";

const ORG = "3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90";

describe("parseAuditQuery", () => {
  it("keeps a valid workspace id, filter and page", () => {
    const q = parseAuditQuery({ org: ORG, type: "ideas", page: "3" });
    expect(q.org).toBe(ORG);
    expect(q.category?.id).toBe("ideas");
    expect(q.page).toBe(3);
  });

  it("ignores anything unexpected", () => {
    const q = parseAuditQuery({ org: "x' or 1=1", type: "action.like.%", page: "-2" });
    expect(q).toEqual({ org: null, category: null, page: 1 });
    expect(parseAuditQuery({ page: "abc" }).page).toBe(1);
    expect(parseAuditQuery({ page: "999999" }).page).toBe(1000);
  });
});

describe("categoryFilter", () => {
  it("uses one LIKE for a single prefix and an OR for several", () => {
    expect(categoryFilter(AUDIT_CATEGORIES.find((c) => c.id === "ideas")!)).toEqual({ kind: "like", pattern: "idea.%" });
    expect(categoryFilter(AUDIT_CATEGORIES.find((c) => c.id === "challenges")!)).toEqual({
      kind: "or",
      expression: "action.like.challenge.%,action.like.plan.%",
    });
  });

  it("covers every action the database records", () => {
    const actions = [
      "challenge.created", "challenge.deleted", "challenge.edited", "challenge.moved", "plan.updated",
      "idea.received", "idea.deleted", "member.joined", "member.removed", "invite.sent", "invite.cancelled",
      "program.created", "program.edited", "program.deleted", "program.challenge_added", "program.challenge_removed",
    ];
    for (const a of actions) {
      expect(AUDIT_CATEGORIES.some((c) => c.prefixes.some((p) => a.startsWith(p))), a).toBe(true);
    }
  });
});

describe("auditHref", () => {
  it("keeps the workspace and filter, and leaves page 1 out", () => {
    expect(auditHref("/dashboard/audit", { org: ORG, type: "members", page: 1 })).toBe(`/dashboard/audit?org=${ORG}&type=members`);
    expect(auditHref("/dashboard/audit", { org: ORG, page: 2 })).toBe(`/dashboard/audit?org=${ORG}&page=2`);
    expect(auditHref("/dashboard/audit", {})).toBe("/dashboard/audit");
  });
});

describe("formatAuditTime", () => {
  const now = new Date("2026-12-31T12:00:00Z");
  it("shows month, day and time, adding the year only for other years", () => {
    expect(formatAuditTime("2026-12-22T09:27:00Z", "UTC", now)).toBe("Dec 22, 09:27 AM");
    expect(formatAuditTime("2025-03-01T15:05:00Z", "UTC", now)).toBe("Mar 1, 2025, 03:05 PM");
  });

  it("uses the given time zone and copes with a bad date", () => {
    expect(formatAuditTime("2026-12-22T09:27:00Z", "Asia/Dhaka", now)).toBe("Dec 22, 03:27 PM");
    expect(formatAuditTime("not a date", "UTC", now)).toBe("");
  });
});

describe("CSV export", () => {
  it("quotes commas, quotes and line breaks", () => {
    expect(csvCell("plain")).toBe("plain");
    expect(csvCell('Edited "Q3, plan"')).toBe('"Edited ""Q3, plan"""');
    expect(csvCell("two\nlines")).toBe('"two\nlines"');
  });

  it("stops a cell from running as a spreadsheet formula", () => {
    expect(csvCell("=HYPERLINK(\"x\")")).toBe('"\'=HYPERLINK(""x"")"');
    expect(csvCell("+1")).toBe("'+1");
    expect(csvCell("@sum")).toBe("'@sum");
  });

  it("writes a header and one row per entry", () => {
    const csv = auditCsv([
      { id: 1, actor_label: "a@b.com", action: "idea.received", summary: "Sam submitted \"X\"", link: "/dashboard/challenges/1", created_at: "2026-12-22T09:27:00Z" },
    ]);
    expect(csv).toBe('When (UTC),Who,What,Details,Link\r\n2026-12-22T09:27:00Z,a@b.com,idea.received,"Sam submitted ""X""",/dashboard/challenges/1\r\n');
  });
});

import { describe, expect, it } from "vitest";
import { buildJudgingProgress, buildOverview, daysLeftLabel, daysUntil, progressLabel, progressPercent } from "./overview";

const challenges = [
  { id: "a", title: "Alpha", status: "active", deadline: "2026-11-30" },
  { id: "b", title: "Beta", status: "draft", deadline: "2026-12-05" },
  { id: "c", title: "Gamma", status: "active", deadline: "2026-11-20" },
  { id: "d", title: "Delta", status: "active", deadline: "2026-12-31" },
  { id: "e", title: "Epsilon", status: "published", deadline: "2026-11-29" },
  { id: "f", title: "Zeta", status: "completed", deadline: "2026-11-29" },
  { id: "g", title: "Eta", status: "archived", deadline: "2026-11-29" },
];

describe("daysUntil", () => {
  it("counts whole days, across months and years", () => {
    expect(daysUntil("2026-11-28", "2026-11-28")).toBe(0);
    expect(daysUntil("2026-12-01", "2026-11-28")).toBe(3);
    expect(daysUntil("2027-01-01", "2026-12-31")).toBe(1);
    expect(daysUntil("2026-11-27", "2026-11-28")).toBe(-1);
  });
});

describe("buildOverview", () => {
  it("counts challenges by status and ideas per challenge", () => {
    const o = buildOverview(challenges, ["a", "a", "c", "a", "d"], "2026-11-28");
    expect(o.total).toBe(7);
    expect(o.live).toBe(5);
    expect(o.open).toBe(3);
    expect(o.drafts).toBe(1);
    expect(o.archived).toBe(1);
    expect(o.ideas).toBe(5);
    expect(o.ideasByChallenge.get("a")).toBe(3);
    expect(o.ideasByChallenge.get("b")).toBeUndefined();
  });

  it("ignores ideas for challenges the person can't see", () => {
    expect(buildOverview(challenges, ["zzz"], "2026-11-28").ideas).toBe(0);
  });

  it("picks the soonest deadline of a challenge open for ideas that hasn't passed", () => {
    // Gamma has passed; Beta, Epsilon, Zeta and Eta aren't open for ideas, so Alpha (in 2 days) is next.
    expect(buildOverview(challenges, [], "2026-11-28").nextDeadline).toEqual({
      id: "a",
      title: "Alpha",
      deadline: "2026-11-30",
      daysLeft: 2,
    });
  });

  it("has no next deadline when every open deadline has passed", () => {
    expect(buildOverview(challenges, [], "2027-02-01").nextDeadline).toBeNull();
    expect(buildOverview([], [], "2026-11-28")).toMatchObject({ total: 0, ideas: 0, nextDeadline: null });
  });
});

describe("daysLeftLabel", () => {
  it("reads naturally", () => {
    expect(daysLeftLabel(0)).toBe("today");
    expect(daysLeftLabel(1)).toBe("tomorrow");
    expect(daysLeftLabel(12)).toBe("in 12 days");
  });
});

describe("buildJudgingProgress", () => {
  const rows = [
    { challenge_id: "a", judges: 2, ideas: 3, criteria: 6, reviews_done: 4 },
    { challenge_id: "b", judges: 0, ideas: 5, criteria: 6, reviews_done: 0 },
    { challenge_id: "c", judges: 1, ideas: 0, criteria: 6, reviews_done: 0 },
    { challenge_id: "d", judges: 3, ideas: 2, criteria: 0, reviews_done: 0 },
  ];

  it("expects ideas x judges reviews and adds them up", () => {
    const p = buildJudgingProgress(rows);
    expect(p.byChallenge.get("a")).toEqual({ done: 4, expected: 6, judges: 2 });
    expect(p.byChallenge.get("d")?.expected).toBe(0); // no criteria means nothing to score
    expect(p.overall).toEqual({ done: 4, expected: 6, judges: 6 });
  });

  it("never reports more reviews done than expected", () => {
    const p = buildJudgingProgress([{ challenge_id: "x", judges: 1, ideas: 1, criteria: 2, reviews_done: 5 }]);
    expect(p.byChallenge.get("x")?.done).toBe(1);
  });

  it("works out a percent, rounded down, or none when nothing is expected", () => {
    expect(progressPercent({ done: 4, expected: 6, judges: 2 })).toBe(66);
    expect(progressPercent({ done: 199, expected: 200, judges: 2 })).toBe(99);
    expect(progressPercent({ done: 0, expected: 0, judges: 0 })).toBeNull();
  });

  it("labels each challenge card", () => {
    const p = buildJudgingProgress(rows);
    expect(progressLabel(p.byChallenge.get("a"))).toBe("judging 4 of 6 reviews");
    expect(progressLabel(p.byChallenge.get("b"))).toBeNull();
    expect(progressLabel(p.byChallenge.get("c"))).toBe("judging: nothing to score yet");
    expect(progressLabel({ done: 6, expected: 6, judges: 2 })).toBe("judging complete");
    expect(progressLabel(undefined)).toBeNull();
  });
});

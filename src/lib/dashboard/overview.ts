// The numbers at the top of the dashboard, worked out from rows the signed-in person is
// allowed to see. Kept free of database code so it can be tested.

export type OverviewChallenge = { id: string; title: string; status: string; deadline: string };

export type Overview = {
  total: number;
  // Public page live (published, active or completed).
  live: number;
  // Open for ideas right now (active).
  open: number;
  drafts: number;
  archived: number;
  ideas: number;
  ideasByChallenge: Map<string, number>;
  // The next deadline that hasn't passed yet among challenges open for ideas, if any.
  nextDeadline: { id: string; title: string; deadline: string; daysLeft: number } | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;

// Whole days from today to an ISO date (YYYY-MM-DD). Today is 0; yesterday is -1.
export function daysUntil(isoDate: string, today: string): number {
  const a = Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10));
  const b = Date.UTC(+isoDate.slice(0, 4), +isoDate.slice(5, 7) - 1, +isoDate.slice(8, 10));
  return Math.round((b - a) / DAY_MS);
}

export function buildOverview(
  challenges: readonly OverviewChallenge[],
  ideaChallengeIds: readonly string[],
  today: string,
): Overview {
  const ideasByChallenge = new Map<string, number>();
  const known = new Set(challenges.map((c) => c.id));
  let ideas = 0;
  for (const id of ideaChallengeIds) {
    if (!known.has(id)) continue;
    ideasByChallenge.set(id, (ideasByChallenge.get(id) ?? 0) + 1);
    ideas += 1;
  }

  const count = (...statuses: string[]) => challenges.filter((c) => statuses.includes(c.status)).length;
  const upcoming = challenges
    .filter((c) => c.status === "active")
    .map((c) => ({ id: c.id, title: c.title, deadline: c.deadline, daysLeft: daysUntil(c.deadline, today) }))
    .filter((c) => c.daysLeft >= 0)
    .sort((a, b) => a.daysLeft - b.daysLeft || a.title.localeCompare(b.title));

  return {
    total: challenges.length,
    live: count("published", "active", "completed"),
    open: count("active"),
    drafts: count("draft"),
    archived: count("archived"),
    ideas,
    ideasByChallenge,
    nextDeadline: upcoming[0] ?? null,
  };
}

export function daysLeftLabel(days: number): string {
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  return `in ${days} days`;
}

// Judging progress, from the judging_progress() database function. A review is one invited
// judge scoring one idea on every criterion, so a challenge expects ideas x judges reviews.
export type ProgressRow = {
  challenge_id: string;
  judges: number;
  ideas: number;
  criteria: number;
  reviews_done: number;
};

export type Progress = { done: number; expected: number; judges: number };

export type JudgingProgress = {
  overall: Progress;
  byChallenge: Map<string, Progress>;
};

export function buildJudgingProgress(rows: readonly ProgressRow[]): JudgingProgress {
  const byChallenge = new Map<string, Progress>();
  const overall: Progress = { done: 0, expected: 0, judges: 0 };
  for (const r of rows) {
    const expected = r.criteria > 0 ? Math.max(0, r.ideas) * Math.max(0, r.judges) : 0;
    const done = Math.min(Math.max(0, r.reviews_done), expected);
    byChallenge.set(r.challenge_id, { done, expected, judges: r.judges });
    overall.done += done;
    overall.expected += expected;
    overall.judges += r.judges;
  }
  return { overall, byChallenge };
}

// Whole percent, rounded down so 99.6% never shows as "100%" before judging is finished.
export function progressPercent(p: Progress): number | null {
  if (p.expected === 0) return null;
  return Math.floor((p.done / p.expected) * 100);
}

// Short text for a challenge card, or null when there is nothing to judge yet.
export function progressLabel(p: Progress | undefined): string | null {
  if (!p || p.judges === 0) return null;
  if (p.expected === 0) return "judging: nothing to score yet";
  if (p.done === p.expected) return "judging complete";
  return `judging ${p.done} of ${p.expected} reviews`;
}

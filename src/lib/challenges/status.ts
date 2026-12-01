// The challenge lifecycle. The database enforces the same rules (migration
// 20261201000000_challenge_statuses.sql); this file is what the screens use to explain them.

export const CHALLENGE_STATUSES = ["draft", "published", "active", "completed", "archived"] as const;
export type ChallengeStatus = (typeof CHALLENGE_STATUSES)[number];

export const STATUS_LABELS: Record<ChallengeStatus, string> = {
  draft: "Draft",
  published: "Published",
  active: "Active",
  completed: "Completed",
  archived: "Archived",
};

// One line on what each status means, shown wherever the status can be changed.
export const STATUS_HINTS: Record<ChallengeStatus, string> = {
  draft: "Private while you prepare it. Nobody else can see it.",
  published: "The public page is live and announces the challenge. Ideas aren't open yet.",
  active: "Open for ideas until the deadline.",
  completed: "Ideas are closed. The page stays up and judging and discussion carry on.",
  archived: "Hidden again and filed away at the bottom of your dashboard.",
};

// The small coloured badge for each status (sticker palette).
export const STATUS_BADGE: Record<ChallengeStatus, string> = {
  draft: "bg-white text-flow-ink",
  published: "bg-flow-blue text-white",
  active: "bg-flow-yellow text-flow-ink",
  completed: "bg-flow-pink text-flow-ink",
  archived: "bg-zinc-200 text-zinc-800",
};

export function isChallengeStatus(value: unknown): value is ChallengeStatus {
  return typeof value === "string" && (CHALLENGE_STATUSES as readonly string[]).includes(value);
}

// Anything unexpected is treated as a draft: private and closed, the safe choice.
export function toStatus(value: unknown): ChallengeStatus {
  return isChallengeStatus(value) ? value : "draft";
}

// The public share page exists for these.
export function isPublicStatus(status: ChallengeStatus): boolean {
  return status === "published" || status === "active" || status === "completed";
}

export function acceptsIdeas(status: ChallengeStatus): boolean {
  return status === "active";
}

// Why a move isn't allowed yet, or null. Anything that shows the public page needs a brief.
export function statusChangeBlocker(target: ChallengeStatus, brief: string | null | undefined): string | null {
  if (!isPublicStatus(target)) return null;
  return brief && brief.trim() !== "" ? null : "Write the brief first (Create plan), then make the challenge public.";
}

// The button text for moving to each status.
export const STATUS_ACTIONS: Record<ChallengeStatus, string> = {
  draft: "Back to draft",
  published: "Publish (announce)",
  active: "Open for ideas",
  completed: "Mark as completed",
  archived: "Archive",
};

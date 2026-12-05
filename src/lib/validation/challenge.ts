// The rules for a challenge, written once with Zod and used by both the form (to show
// messages) and the server (to refuse bad data). The limits match the database's CHECK
// rules in supabase/migrations, so the database never has to say no first.

import { z } from "zod";
import { AUDIENCES, DELIVERY_MODES } from "@/lib/challenges/format";

export const LIMITS = {
  title: { min: 3, max: 200 },
  businessProblem: { min: 10, max: 5000 },
  objectives: { min: 3, max: 5000 },
  targetParticipants: { min: 3, max: 1000 },
  venue: { max: 200 },
  onlineLink: { max: 500 },
} as const;

// An https:// web address, or nothing.
function isHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && Boolean(url.hostname);
  } catch {
    return false;
  }
}

// Today's date as YYYY-MM-DD in UTC. Passed in so tests can pin it.
export function todayISO(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function text(label: string, min: number, max: number) {
  return z
    .string()
    .trim()
    .min(1, `Enter ${label}.`)
    .min(min, `${capitalise(label)} needs at least ${min} characters.`)
    .max(max, `${capitalise(label)} can be at most ${max} characters.`);
}

function capitalise(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function challengeSchema(today: string = todayISO()) {
  return z.object({
    title: text("a title", LIMITS.title.min, LIMITS.title.max),
    business_problem: text(
      "the business problem",
      LIMITS.businessProblem.min,
      LIMITS.businessProblem.max,
    ),
    objectives: text("the objectives", LIMITS.objectives.min, LIMITS.objectives.max),
    target_participants: text(
      "who the participants are",
      LIMITS.targetParticipants.min,
      LIMITS.targetParticipants.max,
    ),
    deadline: z
      .string()
      .trim()
      .min(1, "Pick a deadline.")
      .refine(isRealDate, "Enter a valid date.")
      .refine((value) => !isRealDate(value) || value >= today, "The deadline can't be in the past."),
    audience: z.enum(AUDIENCES, { message: "Choose who the challenge is for." }),
    delivery: z.enum(DELIVERY_MODES, { message: "Choose where it happens." }),
    venue: z
      .string()
      .trim()
      .max(LIMITS.venue.max, `The venue can be at most ${LIMITS.venue.max} characters.`),
    online_link: z
      .string()
      .trim()
      .max(LIMITS.onlineLink.max, `The link can be at most ${LIMITS.onlineLink.max} characters.`)
      .refine((v) => v === "" || isHttpsUrl(v), "Enter a full web address starting with https://"),
  })
  // Keep only what applies to the chosen location: no venue for a virtual event, no link for
  // an in-person one. Empty means "not given".
  .transform((v) => ({
    ...v,
    venue: v.delivery === "virtual" || v.venue === "" ? null : v.venue,
    online_link: v.delivery === "in_person" || v.online_link === "" ? null : v.online_link,
  }));
}

export type ChallengeInput = z.output<ReturnType<typeof challengeSchema>>;
export type ChallengeField = keyof ChallengeInput;
export type ChallengeFieldErrors = Partial<Record<ChallengeField, string>>;

export type ChallengeResult =
  | { ok: true; value: ChallengeInput }
  | { ok: false; errors: ChallengeFieldErrors };

export const CHALLENGE_FIELDS: ChallengeField[] = [
  "title",
  "business_problem",
  "objectives",
  "target_participants",
  "deadline",
  "audience",
  "delivery",
  "venue",
  "online_link",
];
const FIELDS = CHALLENGE_FIELDS;

// Reads the fields out of a submitted form and checks them.
export function parseChallengeForm(
  form: { get(name: string): unknown },
  today: string = todayISO(),
): ChallengeResult {
  const raw: Record<string, unknown> = {};
  for (const field of FIELDS) {
    const value = form.get(field);
    raw[field] = typeof value === "string" ? value : "";
  }

  const parsed = challengeSchema(today).safeParse(raw);
  if (parsed.success) return { ok: true, value: parsed.data };

  // Keep only the first message for each field.
  const errors: ChallengeFieldErrors = {};
  for (const issue of parsed.error.issues) {
    const field = issue.path[0] as ChallengeField | undefined;
    if (field && !errors[field]) errors[field] = issue.message;
  }
  return { ok: false, errors };
}

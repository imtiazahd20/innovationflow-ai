import { z } from "zod";

// What the public share page is allowed to show. The database function returns JSON; we check
// its shape here instead of trusting it, so a surprise in the data can't break the page.
const publicChallengeSchema = z.object({
  id: z.string(),
  title: z.string(),
  // Older answers had no status; they were always open for ideas.
  status: z.string().default("active"),
  // The programme it belongs to, if any (older answers had no such field).
  program: z
    .object({ id: z.string(), name: z.string() })
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  business_problem: z.string(),
  objectives: z.string(),
  target_participants: z.string(),
  deadline: z.string(),
  brief: z.string().nullable(),
  criteria: z.array(
    z.object({ name: z.string(), description: z.string().nullable(), weight: z.number() }),
  ),
  phases: z.array(
    z.object({
      name: z.string(),
      description: z.string().nullable(),
      starts_on: z.string(),
      ends_on: z.string(),
    }),
  ),
});

export type PublicChallenge = z.infer<typeof publicChallengeSchema>;

// Returns the challenge, or null when the data is missing or not the expected shape.
export function parsePublicChallenge(value: unknown): PublicChallenge | null {
  const result = publicChallengeSchema.safeParse(value);
  return result.success ? result.data : null;
}

export function sharePath(id: string): string {
  return `/c/${id}`;
}

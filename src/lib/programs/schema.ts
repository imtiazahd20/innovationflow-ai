// The rules for an innovation programme, shared by the forms and the server actions. The limits
// match the database (migration 20261202000000_innovation_programs.sql).

import { z } from "zod";
import { formatDate } from "@/lib/format";

export const PROGRAM_LIMITS = { name: { min: 3, max: 120 }, description: { max: 2000 } } as const;

const optionalDate = z
  .string()
  .trim()
  .refine((v) => v === "" || isRealDate(v), "Enter a valid date.")
  .transform((v) => (v === "" ? null : v));

export const programSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Enter a name.")
      .min(PROGRAM_LIMITS.name.min, `The name needs at least ${PROGRAM_LIMITS.name.min} characters.`)
      .max(PROGRAM_LIMITS.name.max, `The name can be at most ${PROGRAM_LIMITS.name.max} characters.`),
    description: z
      .string()
      .trim()
      .max(PROGRAM_LIMITS.description.max, `The description can be at most ${PROGRAM_LIMITS.description.max} characters.`)
      .transform((v) => (v === "" ? null : v)),
    starts_on: optionalDate,
    ends_on: optionalDate,
  })
  .refine((p) => !p.starts_on || !p.ends_on || p.ends_on >= p.starts_on, {
    message: "The end date can't be before the start date.",
    path: ["ends_on"],
  });

export type ProgramInput = z.output<typeof programSchema>;
export type ProgramField = "name" | "description" | "starts_on" | "ends_on";
export const PROGRAM_FIELDS: ProgramField[] = ["name", "description", "starts_on", "ends_on"];

export type ProgramFormState = {
  error?: string;
  message?: string;
  fieldErrors?: Partial<Record<ProgramField, string>>;
  values?: Partial<Record<ProgramField, string>>;
};

export function programValues(formData: { get(name: string): unknown }): Partial<Record<ProgramField, string>> {
  const values: Partial<Record<ProgramField, string>> = {};
  for (const f of PROGRAM_FIELDS) {
    const v = formData.get(f);
    values[f] = typeof v === "string" ? v : "";
  }
  return values;
}

export function parseProgramForm(
  formData: { get(name: string): unknown },
): { ok: true; value: ProgramInput } | { ok: false; errors: Partial<Record<ProgramField, string>> } {
  const result = programSchema.safeParse(programValues(formData));
  if (result.success) return { ok: true, value: result.data };
  const errors: Partial<Record<ProgramField, string>> = {};
  for (const issue of result.error.issues) {
    const field = issue.path[0] as ProgramField;
    if (field && !errors[field]) errors[field] = issue.message;
  }
  return { ok: false, errors };
}

// "10 – 15 Jan 2027", "From 10 Jan 2027", "Until 15 Jan 2027", or null with no dates.
export function formatProgramDates(startsOn: string | null, endsOn: string | null): string | null {
  if (startsOn && endsOn) return startsOn === endsOn ? formatDate(startsOn) : `${formatDate(startsOn)} – ${formatDate(endsOn)}`;
  if (startsOn) return `From ${formatDate(startsOn)}`;
  if (endsOn) return `Until ${formatDate(endsOn)}`;
  return null;
}

export function programPath(id: string): string {
  return `/p/${id}`;
}

function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

// What the public programme page may show, checked instead of trusted.
const publicProgramSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  starts_on: z.string().nullable(),
  ends_on: z.string().nullable(),
  challenges: z
    .array(z.object({ id: z.string(), title: z.string(), status: z.string(), deadline: z.string() }))
    .nullable()
    .transform((v) => v ?? []),
});

export type PublicProgram = z.output<typeof publicProgramSchema>;

export function parsePublicProgram(value: unknown): PublicProgram | null {
  const result = publicProgramSchema.safeParse(value);
  return result.success ? result.data : null;
}

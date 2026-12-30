// Every AI request in the app goes through here, so the workspace's Governance settings apply:
//   1. ai_preflight() says whether AI is switched on, whether today's limit is reached, and
//      which model the workspace chose;
//   2. the request goes to Gemini (or doesn't);
//   3. record_ai_use() writes what happened to the Usage & cost log (never the text itself).
// Only server code may import this file.

import type { createClient } from "@/lib/supabase/server";
import { generateJson, type GeminiError, type GeminiResult, type ModelChoice } from "./gemini";

type Supabase = NonNullable<Awaited<ReturnType<typeof createClient>>>;
type Request = Parameters<typeof generateJson>[0];

export type GovernedError = GeminiError | "disabled" | "limit";
export type GovernedResult = { ok: true; data: unknown; model: string } | { ok: false; error: GovernedError };

// AI features, as recorded in the usage log.
export type AiFeature = "plan" | "kit";

type Preflight = { allowed: boolean; reason: string | null; model: string; used_today: number; limit: number };

function isModelChoice(value: unknown): value is ModelChoice {
  return value === "auto" || value === "main" || value === "light";
}

// Messages for the two refusals Governance adds; each feature keeps its own wording for the rest.
export const GOVERNANCE_AI_ERRORS: Record<"disabled" | "limit", string> = {
  disabled: "AI drafting is switched off for this workspace. An admin can turn it on in Governance → AI settings.",
  limit: "This workspace has used today's AI allowance. It resets at midnight UTC, or an admin can raise it in Governance → AI settings.",
};

export async function governedGenerate(
  supabase: Supabase,
  orgId: string,
  feature: AiFeature,
  request: Request,
): Promise<GovernedResult> {
  const { data, error } = await supabase.rpc("ai_preflight", { p_org: orgId });
  let choice: ModelChoice = "auto";
  let governed = true;
  if (error) {
    // The Governance database change isn't applied yet: behave exactly as before.
    console.error("ai preflight failed", error.code);
    governed = false;
  } else {
    const pre = data as Preflight | null;
    if (!pre || !pre.allowed) {
      const reason: "disabled" | "limit" = pre?.reason === "limit" ? "limit" : "disabled";
      await record(supabase, orgId, feature, null, reason, null);
      return { ok: false, error: reason };
    }
    if (isModelChoice(pre.model)) choice = pre.model;
  }

  const started = Date.now();
  const result: GeminiResult = await generateJson(request, choice);
  if (governed) {
    await record(supabase, orgId, feature, result.ok ? result.model : null, result.ok ? "ok" : result.error, Date.now() - started);
  }
  return result;
}

async function record(
  supabase: Supabase,
  orgId: string,
  feature: AiFeature,
  model: string | null,
  outcome: string,
  durationMs: number | null,
) {
  const { error } = await supabase.rpc("record_ai_use", {
    p_org: orgId,
    p_feature: feature,
    p_model: model,
    p_outcome: outcome,
    p_duration_ms: durationMs,
  });
  if (error) console.error("record ai use failed", error.code);
}

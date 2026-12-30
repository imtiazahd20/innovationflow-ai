"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { GOVERNANCE_AI_ERRORS, governedGenerate, type GovernedError } from "@/lib/ai/governed";
import { isChallengeId } from "@/lib/challenges/ids";
import { formatDate } from "@/lib/format";
import { KIT_SCHEMA, KIT_SYSTEM_PROMPT, buildKitPrompt, normalizeKit, parseKitForm, type KitDraft, type KitField } from "@/lib/kit/schema";
import { NOT_CONFIGURED_MESSAGE } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { LIMITS, todayISO } from "@/lib/validation/challenge";

const GONE = "This challenge no longer exists, or you can't manage it.";

type Session = { ok: true; supabase: NonNullable<Awaited<ReturnType<typeof createClient>>> } | { ok: false; error: string };

async function managerSession(id: string): Promise<Session> {
  if (!isChallengeId(id)) return { ok: false, error: GONE };
  const supabase = await createClient();
  if (!supabase) return { ok: false, error: NOT_CONFIGURED_MESSAGE };
  const { data: userData, error } = await supabase.auth.getUser();
  if (error || !userData.user) redirect("/login");
  // Only the challenge's admins and organisers. The database rules enforce this as well.
  const { data: canManage } = await supabase.rpc("can_manage_challenge", { p_challenge: id });
  if (canManage !== true) return { ok: false, error: GONE };
  return { ok: true, supabase };
}

export type KitState = { error?: string; message?: string; fieldErrors?: Partial<Record<KitField, string>> };

export async function saveKit(id: string, _prev: KitState, formData: FormData): Promise<KitState> {
  const parsed = parseKitForm(formData);
  if (!parsed.ok) return { fieldErrors: parsed.errors, error: "Some parts are too long. See the notes below." };
  const s = await managerSession(id);
  if (!s.ok) return { error: s.error };
  const { data, error } = await s.supabase.from("challenges").update(parsed.value).eq("id", id).select("id");
  if (error) {
    console.error("saveKit failed", error.code);
    return { error: "We couldn't save the kit. Please try again in a moment." };
  }
  if (!data || data.length === 0) return { error: GONE };
  revalidatePath(`/dashboard/challenges/${id}/kit`);
  revalidatePath(`/c/${id}`);
  return { message: "Kit saved." };
}

export type KitAiResult = { ok: true; draft: KitDraft } | { ok: false; error: string };

const AI_ERRORS: Record<GovernedError, string> = {
  ...GOVERNANCE_AI_ERRORS,
  "not-configured": "AI drafting isn't switched on yet. You can still write the kit yourself.",
  quota: "The free AI allowance is used up for now. Try again in a minute.",
  blocked: "The AI couldn't write this. Try rewording the challenge, or write it yourself.",
  "bad-response": "The AI sent back something we couldn't use. Please try again.",
  unavailable: "The AI service didn't respond. Please try again in a moment.",
  "bad-key": "The AI key isn't working (Google rejected it). The site owner needs to renew it in Google AI Studio and update it on Vercel.",
};

// Asks Gemini for the whole kit (plus three title ideas). Nothing is saved here: the editor
// shows the draft (all of it, or only the section being regenerated) for a person to check.
export async function draftKitWithAi(id: string): Promise<KitAiResult> {
  const s = await managerSession(id);
  if (!s.ok) return { ok: false, error: s.error };
  const { data: c, error } = await s.supabase
    .from("challenges")
    .select("organization_id, title, business_problem, objectives, target_participants, deadline, audience, delivery, venue, brief")
    .eq("id", id)
    .maybeSingle();
  if (error || !c) return { ok: false, error: error ? "We couldn't load this challenge. Please try again." : GONE };

  const result = await governedGenerate(s.supabase, c.organization_id, "kit", {
    system: KIT_SYSTEM_PROMPT,
    prompt: buildKitPrompt(c, todayISO(), formatDate(c.deadline)),
    schema: KIT_SCHEMA as unknown as Record<string, unknown>,
  });
  if (!result.ok) return { ok: false, error: AI_ERRORS[result.error] };
  const draft = normalizeKit(result.data, c.title);
  if (!draft) return { ok: false, error: AI_ERRORS["bad-response"] };
  return { ok: true, draft };
}

// Replaces the challenge title with one the organiser picked from the AI's suggestions.
export async function applySuggestedTitle(id: string, title: string): Promise<{ error?: string }> {
  const clean = typeof title === "string" ? title.trim() : "";
  if (clean.length < LIMITS.title.min || clean.length > LIMITS.title.max) return { error: "That title isn't valid." };
  const s = await managerSession(id);
  if (!s.ok) return { error: s.error };
  const { data, error } = await s.supabase.from("challenges").update({ title: clean }).eq("id", id).select("id");
  if (error) {
    console.error("applySuggestedTitle failed", error.code);
    return { error: "We couldn't change the title. Please try again." };
  }
  if (!data || data.length === 0) return { error: GONE };
  revalidatePath(`/dashboard/challenges/${id}`, "layout");
  revalidatePath("/dashboard");
  revalidatePath(`/c/${id}`);
  return {};
}

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isChallengeId } from "@/lib/challenges/ids";
import { parseProgramForm, programValues, type ProgramFormState } from "@/lib/programs/schema";
import { NOT_CONFIGURED_MESSAGE } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

// Every action re-checks who is signed in; the database rules then decide whether they are an
// admin or organiser of the programme's workspace. Nothing trusts the browser.

const GENERIC = "Something went wrong. Please try again in a moment.";
const isId = isChallengeId; // any UUID

async function session() {
  const supabase = await createClient();
  if (!supabase) return { error: NOT_CONFIGURED_MESSAGE } as const;
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) redirect("/login");
  return { supabase, user: data.user } as const;
}

function refresh(programId?: string) {
  revalidatePath("/dashboard/programs");
  revalidatePath("/dashboard");
  if (programId) {
    revalidatePath(`/dashboard/programs/${programId}`);
    revalidatePath(`/p/${programId}`);
  }
}

export async function createProgram(_prev: ProgramFormState, formData: FormData): Promise<ProgramFormState> {
  const values = programValues(formData);
  const parsed = parseProgramForm(formData);
  if (!parsed.ok) return { fieldErrors: parsed.errors, values };
  const orgId = formData.get("organization_id");
  if (!isId(orgId)) return { error: "Pick a workspace.", values };

  const s = await session();
  if ("error" in s) return { error: s.error, values };
  const { data, error } = await s.supabase
    .from("innovation_programs")
    .insert({ ...parsed.value, organization_id: orgId, created_by: s.user.id })
    .select("id")
    .single();
  if (error || !data) {
    console.error("createProgram failed", error?.code);
    const message =
      error?.code === "42501"
        ? "Only admins and organisers of that workspace can create programmes."
        : "We couldn't save the programme. Please try again in a moment.";
    return { error: message, values };
  }
  refresh(data.id);
  redirect(`/dashboard/programs/${data.id}`);
}

export async function updateProgram(programId: string, _prev: ProgramFormState, formData: FormData): Promise<ProgramFormState> {
  const values = programValues(formData);
  if (!isId(programId)) return { error: GENERIC, values };
  const parsed = parseProgramForm(formData);
  if (!parsed.ok) return { fieldErrors: parsed.errors, values };

  const s = await session();
  if ("error" in s) return { error: s.error, values };
  const { data, error } = await s.supabase
    .from("innovation_programs")
    .update(parsed.value)
    .eq("id", programId)
    .select("id");
  if (error) {
    console.error("updateProgram failed", error.code);
    return { error: GENERIC, values };
  }
  if (!data || data.length === 0) return { error: "This programme no longer exists or you can't change it.", values };
  refresh(programId);
  return { message: "Programme saved.", values };
}

export type SimpleState = { error?: string };

export async function deleteProgram(programId: string): Promise<SimpleState> {
  if (!isId(programId)) return { error: GENERIC };
  const s = await session();
  if ("error" in s) return { error: s.error };
  const { data, error } = await s.supabase.from("innovation_programs").delete().eq("id", programId).select("id");
  if (error) {
    console.error("deleteProgram failed", error.code);
    return { error: GENERIC };
  }
  if (!data || data.length === 0) return { error: "This programme no longer exists or you can't delete it." };
  refresh(programId);
  redirect("/dashboard/programs?deleted=1");
}

// Puts a challenge into this programme (or takes it out with programId = null). The database
// refuses a programme from another workspace.
async function setChallengeProgram(challengeId: string, programId: string | null): Promise<SimpleState> {
  if (!isId(challengeId) || (programId !== null && !isId(programId))) return { error: GENERIC };
  const s = await session();
  if ("error" in s) return { error: s.error };
  const { data, error } = await s.supabase
    .from("challenges")
    .update({ program_id: programId })
    .eq("id", challengeId)
    .select("id");
  if (error) {
    console.error("setChallengeProgram failed", error.code);
    return {
      error:
        error.code === "23514"
          ? "That challenge belongs to another workspace, so it can't join this programme."
          : GENERIC,
    };
  }
  if (!data || data.length === 0) return { error: "That challenge no longer exists or you can't change it." };
  revalidatePath(`/dashboard/challenges/${challengeId}`);
  revalidatePath(`/c/${challengeId}`);
  return {};
}

export async function addChallengeToProgram(programId: string, _prev: SimpleState, formData: FormData): Promise<SimpleState> {
  const challengeId = formData.get("challenge_id");
  if (!isId(challengeId)) return { error: "Pick a challenge to add." };
  const result = await setChallengeProgram(challengeId, programId);
  if (!result.error) refresh(programId);
  return result;
}

export async function removeChallengeFromProgram(programId: string, challengeId: string): Promise<SimpleState> {
  const result = await setChallengeProgram(challengeId, null);
  if (!result.error) refresh(programId);
  return result;
}

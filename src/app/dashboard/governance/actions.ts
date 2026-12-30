"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isChallengeId } from "@/lib/challenges/ids";
import { TEAM_RESULT_MESSAGES, parseSettingsForm } from "@/lib/governance";
import { inviteSchema, isOrgRole, orgNameSchema } from "@/lib/orgs/roles";
import { NOT_CONFIGURED_MESSAGE } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

// Governance actions. Each one re-checks who is signed in; the database functions then decide
// whether they are an admin of the workspace. Nothing here trusts the browser.

export type GovState = { error?: string; message?: string; done?: boolean };

const GENERIC = "Something went wrong. Please try again in a moment.";
const isId = isChallengeId; // any UUID

async function session() {
  const supabase = await createClient();
  if (!supabase) return { error: NOT_CONFIGURED_MESSAGE } as const;
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) redirect("/login");
  return { supabase, user: data.user } as const;
}

function refresh(orgId: string) {
  revalidatePath("/dashboard/governance", "layout");
  revalidatePath(`/dashboard/organizations/${orgId}`);
  revalidatePath("/dashboard");
}

function teamResult(data: unknown): GovState {
  if (data === "ok") return { done: true };
  return { error: (typeof data === "string" && TEAM_RESULT_MESSAGES[data]) || GENERIC };
}

// --- Controls and AI settings ------------------------------------------------------------------

export async function saveSettings(orgId: string, section: "controls" | "ai", _prev: GovState, formData: FormData): Promise<GovState> {
  if (!isId(orgId) || (section !== "controls" && section !== "ai")) return { error: GENERIC };
  const parsed = parseSettingsForm(formData, section);
  if (!parsed.ok) return { error: parsed.error };
  const s = await session();
  if ("error" in s) return { error: s.error };
  const { data, error } = await s.supabase.rpc("update_org_settings", { p_org: orgId, p_changes: parsed.changes });
  if (error) {
    console.error("save settings failed", error.code);
    return { error: GENERIC };
  }
  if (data === "forbidden") return { error: "Only admins can change these settings." };
  if (data !== "ok") return { error: GENERIC };
  refresh(orgId);
  return { done: true, message: "Saved. The change applies straight away." };
}

export async function renameWorkspace(orgId: string, _prev: GovState, formData: FormData): Promise<GovState> {
  if (!isId(orgId)) return { error: GENERIC };
  const parsed = orgNameSchema.safeParse(formData.get("name") ?? "");
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const s = await session();
  if ("error" in s) return { error: s.error };
  const { data, error } = await s.supabase.from("organizations").update({ name: parsed.data }).eq("id", orgId).select("id");
  if (error) {
    console.error("rename workspace failed", error.code);
    return { error: GENERIC };
  }
  if (!data || data.length === 0) return { error: "Only admins can rename the workspace." };
  refresh(orgId);
  return { done: true, message: "Name saved." };
}

// --- Team & roles -------------------------------------------------------------------------------

export async function invitePerson(orgId: string, _prev: GovState, formData: FormData): Promise<GovState> {
  if (!isId(orgId)) return { error: GENERIC };
  const parsed = inviteSchema.safeParse({ email: formData.get("email") ?? "", role: formData.get("role") ?? "" });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const s = await session();
  if ("error" in s) return { error: s.error };

  const { data: existing } = await s.supabase
    .from("organization_members")
    .select("user_id")
    .eq("organization_id", orgId)
    .eq("email", parsed.data.email)
    .eq("role", parsed.data.role)
    .limit(1);
  if (existing && existing.length > 0) return { error: "That person already has this role." };

  const { error } = await s.supabase
    .from("organization_invites")
    .insert({ organization_id: orgId, email: parsed.data.email, role: parsed.data.role, invited_by: s.user.id });
  if (error) {
    if (error.code === "23505") return { error: "That person has already been invited with this role." };
    if (error.code === "42501") return { error: "Only admins can invite people." };
    console.error("invite failed", error.code);
    return { error: GENERIC };
  }
  refresh(orgId);
  return { done: true, message: `Invitation saved. ${parsed.data.email} joins as soon as they sign in (or sign up) with that address.` };
}

export async function setPaused(orgId: string, userId: string, paused: boolean): Promise<GovState> {
  if (!isId(orgId) || !isId(userId)) return { error: GENERIC };
  const s = await session();
  if ("error" in s) return { error: s.error };
  const { data, error } = await s.supabase.rpc("set_member_paused", { p_org: orgId, p_user: userId, p_paused: paused === true });
  if (error) {
    console.error("set paused failed", error.code);
    return { error: GENERIC };
  }
  refresh(orgId);
  return teamResult(data);
}

export async function addRole(orgId: string, userId: string, role: string): Promise<GovState> {
  if (!isId(orgId) || !isId(userId) || !isOrgRole(role)) return { error: GENERIC };
  const s = await session();
  if ("error" in s) return { error: s.error };
  const { data, error } = await s.supabase.rpc("add_member_role", { p_org: orgId, p_user: userId, p_role: role });
  if (error) {
    console.error("add role failed", error.code);
    return { error: GENERIC };
  }
  refresh(orgId);
  return teamResult(data);
}

export async function removeRole(orgId: string, userId: string, role: string): Promise<GovState> {
  if (!isId(orgId) || !isId(userId) || !isOrgRole(role)) return { error: GENERIC };
  const s = await session();
  if ("error" in s) return { error: s.error };
  const { data, error } = await s.supabase.rpc("remove_org_member", { p_org: orgId, p_user: userId, p_role: role });
  if (error) {
    console.error("remove role failed", error.code);
    return { error: GENERIC };
  }
  refresh(orgId);
  if (data === "ok" && userId === s.user.id && role === "admin") redirect("/dashboard");
  return teamResult(data);
}

export async function removePerson(orgId: string, userId: string): Promise<GovState> {
  if (!isId(orgId) || !isId(userId)) return { error: GENERIC };
  const s = await session();
  if ("error" in s) return { error: s.error };
  const { data, error } = await s.supabase.rpc("remove_org_person", { p_org: orgId, p_user: userId });
  if (error) {
    console.error("remove person failed", error.code);
    return { error: GENERIC };
  }
  refresh(orgId);
  return teamResult(data);
}

export async function cancelInvites(orgId: string, inviteIds: string[]): Promise<GovState> {
  const ids = Array.isArray(inviteIds) ? inviteIds.filter(isId).slice(0, 20) : [];
  if (!isId(orgId) || ids.length === 0) return { error: GENERIC };
  const s = await session();
  if ("error" in s) return { error: s.error };
  const { error } = await s.supabase.from("organization_invites").delete().in("id", ids).eq("organization_id", orgId);
  if (error) {
    console.error("cancel invites failed", error.code);
    return { error: GENERIC };
  }
  refresh(orgId);
  return { done: true };
}

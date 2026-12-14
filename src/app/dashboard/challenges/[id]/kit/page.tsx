import { Suspense } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { isGeminiConfigured } from "@/lib/ai/gemini";
import { isChallengeId } from "@/lib/challenges/ids";
import { sharePath } from "@/lib/challenges/public";
import { APP_NAME } from "@/lib/config";
import { KIT_FIELDS, type Kit } from "@/lib/kit/schema";
import { createClient } from "@/lib/supabase/server";
import { ChallengeTabs } from "../challenge-tabs";
import { applySuggestedTitle, draftKitWithAi, saveKit } from "./actions";
import { KitEditor } from "./kit-editor";

export const metadata = { title: `Challenge kit · ${APP_NAME}` };

type Props = { params: Promise<{ id: string }> };

export default function KitPage({ params }: Props) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-6 py-12">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-xl border-2 border-flow-ink bg-flow-yellow" aria-hidden />}>
        <KitLoader params={params} />
      </Suspense>
    </main>
  );
}

async function KitLoader({ params }: Props) {
  const { id } = await params;
  if (!isChallengeId(id)) notFound();

  const supabase = await createClient();
  if (!supabase) {
    return <p className="rounded-xl border-2 border-flow-ink bg-flow-yellow p-5 text-flow-ink">The database isn&apos;t connected yet.</p>;
  }
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) redirect("/login");

  // Only admins and organisers of the workspace can read the challenge row (and its kit).
  const { data: c, error } = await supabase
    .from("challenges")
    .select(["id", "title", ...KIT_FIELDS].join(", "))
    .eq("id", id)
    .maybeSingle();
  if (error) {
    console.error("load kit failed", error.code);
    return (
      <p role="alert" className="rounded-xl border-2 border-flow-ink bg-flow-red p-5 text-white">
        We couldn&apos;t load this challenge. Reload the page to try again.
      </p>
    );
  }
  if (!c) notFound();
  const row = c as unknown as Record<string, string | null> & { id: string; title: string };
  const initial = Object.fromEntries(KIT_FIELDS.map((f) => [f, row[f] ?? ""])) as Kit;

  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host") ?? "localhost:3000";
  const proto = requestHeaders.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");

  return (
    <>
      <header className="flex flex-col gap-3">
        <Link href={`/dashboard/challenges/${id}`} className="text-sm font-medium text-flow-blue hover:underline">
          ← Back to challenge
        </Link>
        <p className="text-sm font-semibold uppercase tracking-widest text-flow-red">Challenge kit</p>
        <h1 className="font-display text-3xl font-black uppercase tracking-tight text-flow-ink break-words">{row.title}</h1>
        <p className="text-zinc-800">
          Everything around the plan: who can take part, teams, what to submit, how you&apos;ll measure success, and
          ready-to-send announcements. The brief, criteria and timeline live in{" "}
          <Link href={`/dashboard/challenges/${id}/plan`} className="font-medium text-flow-blue underline">
            the plan
          </Link>
          .
        </p>
      </header>
      <ChallengeTabs id={id} current="kit" canEdit />
      <KitEditor
        // Visited pages stay alive in the background; the key refreshes the editor after a save.
        key={JSON.stringify(initial) + row.title}
        initial={initial}
        title={row.title}
        shareUrl={`${proto}://${host}${sharePath(id)}`}
        save={saveKit.bind(null, id)}
        aiDraft={isGeminiConfigured() ? draftKitWithAi.bind(null, id) : undefined}
        applyTitle={applySuggestedTitle.bind(null, id)}
      />
    </>
  );
}

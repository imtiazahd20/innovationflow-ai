import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { APP_NAME } from "@/lib/config";
import { canManageChallenges } from "@/lib/orgs/roles";
import { prepareWorkspaces } from "@/lib/orgs/server";
import { formatProgramDates } from "@/lib/programs/schema";
import { createClient } from "@/lib/supabase/server";
import { createProgram } from "./actions";
import { ProgramForm } from "./program-forms";

export const metadata = { title: `Programmes · ${APP_NAME}` };

export default function ProgramsPage({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-8 px-6 py-12">
      <header className="flex flex-col gap-2">
        <p className="text-sm font-semibold uppercase tracking-widest text-flow-red">Innovation Sprint Planner</p>
        <h1 className="font-display text-3xl font-black uppercase tracking-tight text-flow-ink">Programmes</h1>
        <p className="max-w-2xl text-zinc-800">
          A programme groups several challenges under one name, such as an innovation week or a
          hackathon season, with its own public page listing the challenges people can see.
        </p>
      </header>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-xl border-2 border-flow-ink bg-flow-yellow" aria-hidden />}>
        <ProgramsContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function ProgramsContent({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const supabase = await createClient();
  if (!supabase) {
    return <p className="rounded-xl border-2 border-flow-ink bg-flow-yellow p-5 text-flow-ink">The database isn&apos;t connected yet.</p>;
  }
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) redirect("/login");
  const { deleted } = await searchParams;

  const workspaces = ((await prepareWorkspaces(supabase, userData.user.id)) ?? []).filter((w) => canManageChallenges(w.roles));
  const workspaceName = new Map(workspaces.map((w) => [w.id, w.name]));

  // The database only returns programmes of workspaces where this person is an admin or organiser.
  const { data: rows, error } = await supabase
    .from("innovation_programs")
    .select("id, organization_id, name, starts_on, ends_on")
    .order("created_at", { ascending: false });
  if (error) console.error("load programmes failed", error.code);
  const programs = rows ?? [];

  const { data: linked } = programs.length
    ? await supabase.from("challenges").select("program_id").not("program_id", "is", null)
    : { data: [] };
  const counts = new Map<string, number>();
  for (const r of linked ?? []) counts.set(r.program_id, (counts.get(r.program_id) ?? 0) + 1);

  return (
    <>
      {deleted ? (
        <p role="status" className="rounded-lg border-2 border-flow-ink bg-flow-yellow px-4 py-3 text-sm text-flow-ink">
          Programme deleted. Its challenges are still on your dashboard.
        </p>
      ) : null}

      {error ? (
        <p role="alert" className="rounded-lg border-2 border-flow-ink bg-flow-red px-4 py-3 text-sm text-white">
          We couldn&apos;t load your programmes. Reload the page to try again.
        </p>
      ) : programs.length === 0 ? (
        <section className="flex flex-col items-center gap-2 rounded-xl border-4 border-dashed border-flow-ink bg-white px-6 py-12 text-center">
          <h2 className="font-display text-lg font-black uppercase text-flow-ink">No programmes yet</h2>
          <p className="max-w-md text-sm text-zinc-800">Create one below, then add challenges to it from its page.</p>
        </section>
      ) : (
        <section aria-labelledby="programs-heading" className="flex flex-col gap-3">
          <h2 id="programs-heading" className="font-display text-lg font-black uppercase text-flow-ink">
            {programs.length} {programs.length === 1 ? "programme" : "programmes"}
          </h2>
          <ul className="flex flex-col gap-3">
            {programs.map((p) => {
              const dates = formatProgramDates(p.starts_on, p.ends_on);
              const n = counts.get(p.id) ?? 0;
              return (
                <li key={p.id}>
                  <Link
                    href={`/dashboard/programs/${p.id}`}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-flow-ink bg-white p-5 transition-colors hover:bg-flow-yellow/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flow-ink"
                  >
                    <div className="min-w-0">
                      <h3 className="truncate text-base font-bold text-flow-ink">{p.name}</h3>
                      <p className="mt-1 text-sm text-zinc-800">
                        {n} {n === 1 ? "challenge" : "challenges"}
                        {dates ? ` · ${dates}` : ""}
                        {workspaces.length > 1 && workspaceName.get(p.organization_id) ? ` · ${workspaceName.get(p.organization_id)}` : ""}
                      </p>
                    </div>
                    <span className="rounded-full border-2 border-flow-ink bg-flow-blue px-3 py-1 text-xs font-semibold text-white">Programme</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {workspaces.length > 0 ? (
        <section aria-labelledby="new-program-heading" className="flex flex-col gap-4 rounded-2xl border-4 border-flow-ink bg-white p-5 shadow-[6px_6px_0_0_#0d0d0d]">
          <h2 id="new-program-heading" className="font-display text-xl font-black uppercase text-flow-ink">
            New programme
          </h2>
          <ProgramForm action={createProgram} workspaces={workspaces.map((w) => ({ id: w.id, name: w.name }))} submitLabel="Create programme" />
        </section>
      ) : (
        <p className="rounded-xl border-2 border-dashed border-flow-ink p-4 text-sm text-zinc-800">
          Only admins and organisers can create programmes, and you aren&apos;t one in any workspace yet.
        </p>
      )}
    </>
  );
}

import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { APP_NAME } from "@/lib/config";
import { isChallengeId } from "@/lib/challenges/ids";
import { STATUS_BADGE, STATUS_LABELS, isPublicStatus, toStatus } from "@/lib/challenges/status";
import { formatDate } from "@/lib/format";
import { formatProgramDates, programPath } from "@/lib/programs/schema";
import { createClient } from "@/lib/supabase/server";
import { addChallengeToProgram, deleteProgram, removeChallengeFromProgram, updateProgram } from "../actions";
import { AddChallengeForm, DeleteProgramButton, ProgramForm, RemoveChallengeButton } from "../program-forms";

export const metadata = { title: `Programme · ${APP_NAME}` };

type Props = { params: Promise<{ id: string }> };

export default function ProgramPage({ params }: Props) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-8 px-6 py-12">
      <Link href="/dashboard/programs" className="text-sm font-medium text-flow-blue hover:underline">
        ← Programmes
      </Link>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-xl border-2 border-flow-ink bg-flow-yellow" aria-hidden />}>
        <ProgramContent params={params} />
      </Suspense>
    </main>
  );
}

const card = "flex flex-col gap-4 rounded-2xl border-4 border-flow-ink bg-white p-5 shadow-[6px_6px_0_0_#0d0d0d]";

async function ProgramContent({ params }: Props) {
  const { id } = await params;
  if (!isChallengeId(id)) notFound();

  const supabase = await createClient();
  if (!supabase) {
    return <p className="rounded-xl border-2 border-flow-ink bg-flow-yellow p-5 text-flow-ink">The database isn&apos;t connected yet.</p>;
  }
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) redirect("/login");

  // Only admins and organisers of its workspace get the programme back.
  const { data: program, error } = await supabase
    .from("innovation_programs")
    .select("id, organization_id, name, description, starts_on, ends_on")
    .eq("id", id)
    .maybeSingle();
  if (error) {
    console.error("load programme failed", error.code);
    return (
      <p role="alert" className="rounded-xl border-2 border-flow-ink bg-flow-red p-5 text-white">
        We couldn&apos;t load this programme. Reload the page to try again.
      </p>
    );
  }
  if (!program) notFound();

  const { data: challengeRows } = await supabase
    .from("challenges")
    .select("id, title, status, deadline, program_id")
    .eq("organization_id", program.organization_id)
    .order("deadline", { ascending: true });
  const all = challengeRows ?? [];
  const inProgram = all.filter((c) => c.program_id === program.id);
  const candidates = all
    .filter((c) => c.program_id === null && c.status !== "archived")
    .map((c) => ({ id: c.id, title: c.title, note: STATUS_LABELS[toStatus(c.status)] }));
  const hasPublic = inProgram.some((c) => isPublicStatus(toStatus(c.status)));
  const dates = formatProgramDates(program.starts_on, program.ends_on);

  return (
    <>
      <header className="flex flex-col gap-2">
        <p className="text-sm font-semibold uppercase tracking-widest text-flow-red">Programme</p>
        <h1 className="font-display text-3xl font-black uppercase tracking-tight text-flow-ink break-words">{program.name}</h1>
        {dates ? <p className="text-sm text-zinc-800">{dates}</p> : null}
        {program.description ? <p className="max-w-2xl whitespace-pre-line text-flow-ink">{program.description}</p> : null}
      </header>

      <section aria-labelledby="program-challenges-heading" className={card}>
        <h2 id="program-challenges-heading" className="font-display text-xl font-black uppercase text-flow-ink">
          Challenges ({inProgram.length})
        </h2>
        {inProgram.length === 0 ? (
          <p className="text-sm text-zinc-800">No challenges yet. Add one below.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {inProgram.map((c) => {
              const status = toStatus(c.status);
              return (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-flow-ink p-3">
                  <div className="min-w-0">
                    <Link href={`/dashboard/challenges/${c.id}`} className="font-bold text-flow-ink hover:underline">
                      {c.title}
                    </Link>
                    <p className="text-sm text-zinc-800">Deadline {formatDate(c.deadline)}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={`rounded-full border-2 border-flow-ink px-3 py-1 text-xs font-semibold ${STATUS_BADGE[status]}`}>
                      {STATUS_LABELS[status]}
                    </span>
                    <RemoveChallengeButton title={c.title} action={removeChallengeFromProgram.bind(null, program.id, c.id)} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <div className="border-t-2 border-flow-ink/20 pt-4">
          <AddChallengeForm action={addChallengeToProgram.bind(null, program.id)} options={candidates} />
        </div>
      </section>

      <section aria-labelledby="program-public-heading" className={card}>
        <h2 id="program-public-heading" className="font-display text-xl font-black uppercase text-flow-ink">
          Public page
        </h2>
        {hasPublic ? (
          <>
            <p className="text-sm text-zinc-800">
              Anyone with this link sees the programme and its public challenges (published, active or completed).
              Drafts and archived challenges never appear.
            </p>
            <p>
              <Link href={programPath(program.id)} className="font-medium text-flow-blue underline break-all">
                {programPath(program.id)}
              </Link>
            </p>
          </>
        ) : (
          <p className="text-sm text-zinc-800">
            The public page appears once at least one of its challenges is published, active or completed.
          </p>
        )}
      </section>

      <section aria-labelledby="program-edit-heading" className={card}>
        <h2 id="program-edit-heading" className="font-display text-xl font-black uppercase text-flow-ink">
          Details
        </h2>
        <ProgramForm
          action={updateProgram.bind(null, program.id)}
          submitLabel="Save programme"
          initialValues={{
            name: program.name,
            description: program.description ?? "",
            starts_on: program.starts_on ?? "",
            ends_on: program.ends_on ?? "",
          }}
        />
      </section>

      <div className="border-t-4 border-flow-ink pt-6">
        <DeleteProgramButton action={deleteProgram.bind(null, program.id)} />
      </div>
    </>
  );
}

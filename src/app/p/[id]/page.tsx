import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { APP_NAME } from "@/lib/config";
import { isChallengeId } from "@/lib/challenges/ids";
import { sharePath } from "@/lib/challenges/public";
import { toStatus } from "@/lib/challenges/status";
import { formatDate } from "@/lib/format";
import { isClosed } from "@/lib/ideas/schema";
import { formatProgramDates, parsePublicProgram } from "@/lib/programs/schema";
import { createClient } from "@/lib/supabase/server";
import { todayISO } from "@/lib/validation/challenge";

// Public page for an innovation programme. No sign-in needed. It lists only the programme's
// public challenges; "noindex" because it is shared by link, not advertised.
export const metadata = {
  title: `Programme · ${APP_NAME}`,
  robots: { index: false, follow: false },
};

type Props = { params: Promise<{ id: string }> };

export default function PublicProgramPage({ params }: Props) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-6 py-12">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-xl border-2 border-flow-ink bg-flow-yellow" aria-hidden />}>
        <PublicProgram params={params} />
      </Suspense>
    </main>
  );
}

// The same words as the badge on a challenge's own public page.
function stageOf(status: string, deadline: string, today: string) {
  const s = toStatus(status);
  if (s === "published") return { label: "Opening soon", className: "bg-flow-blue text-white" };
  if (s === "completed") return { label: "Finished", className: "bg-flow-pink text-flow-ink" };
  if (isClosed(deadline, today)) return { label: "Closed", className: "bg-flow-pink text-flow-ink" };
  return { label: "Open for ideas", className: "bg-flow-yellow text-flow-ink" };
}

async function PublicProgram({ params }: Props) {
  const { id } = await params;
  if (!isChallengeId(id)) notFound();

  const supabase = await createClient();
  if (!supabase) {
    return (
      <p className="rounded-xl border-2 border-flow-ink bg-flow-yellow p-5 text-flow-ink">
        The database connection hasn&apos;t been set up yet.
      </p>
    );
  }

  // The database only answers while the programme has at least one public challenge, so an
  // empty programme, a deleted one and a made-up id all look the same: "not found".
  const { data, error } = await supabase.rpc("get_public_program", { p_id: id });
  if (error) {
    console.error("load public programme failed", error.code);
    return (
      <p role="alert" className="rounded-xl border-2 border-flow-ink bg-flow-red p-5 text-white">
        We couldn&apos;t load this programme. Reload the page to try again.
      </p>
    );
  }
  const program = parsePublicProgram(data);
  if (!program) notFound();
  const dates = formatProgramDates(program.starts_on, program.ends_on);
  const today = todayISO();

  return (
    <>
      <header className="flex flex-col gap-3">
        <p className="text-sm font-black uppercase tracking-widest text-flow-red">Innovation programme</p>
        <h1 className="font-display text-4xl font-black uppercase tracking-tight text-flow-ink break-words">{program.name}</h1>
        {dates ? <p className="text-sm text-zinc-800">{dates}</p> : null}
        {program.description ? <p className="whitespace-pre-line text-flow-ink">{program.description}</p> : null}
      </header>

      <section aria-labelledby="program-challenges" className="flex flex-col gap-4 border-t-4 border-flow-ink pt-6">
        <h2 id="program-challenges" className="font-display text-xl font-black uppercase text-flow-ink">
          {program.challenges.length === 1 ? "1 challenge" : `${program.challenges.length} challenges`}
        </h2>
        <ul className="flex flex-col gap-3">
          {program.challenges.map((c) => {
            const stage = stageOf(c.status, c.deadline, today);
            return (
              <li key={c.id}>
                <Link
                  href={sharePath(c.id)}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-4 border-flow-ink bg-white p-5 shadow-[4px_4px_0_0_#0d0d0d] transition-colors hover:bg-flow-yellow/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flow-ink"
                >
                  <div className="min-w-0">
                    <h3 className="text-lg font-black text-flow-ink">{c.title}</h3>
                    <p className="mt-1 text-sm text-zinc-800">Deadline {formatDate(c.deadline)}</p>
                  </div>
                  <span className={`rounded-full border-2 border-flow-ink px-3 py-1 text-xs font-semibold ${stage.className}`}>
                    {stage.label}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <p className="border-t-4 border-flow-ink pt-6 text-sm text-zinc-800">
        Made with{" "}
        <Link href="/" className="font-medium text-flow-blue hover:underline">
          {APP_NAME}
        </Link>
        .
      </p>
    </>
  );
}

import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Dropdown } from "@/components/dropdown";
import { APP_NAME } from "@/lib/config";
import { isChallengeId } from "@/lib/challenges/ids";
import { parsePublicChallenge } from "@/lib/challenges/public";
import { formatSummary } from "@/lib/challenges/format";
import { toStatus } from "@/lib/challenges/status";
import { programPath } from "@/lib/programs/schema";
import { isClosed } from "@/lib/ideas/schema";
import { formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { todayISO } from "@/lib/validation/challenge";
import { submitIdea } from "./actions";
import { IdeaForm } from "./idea-form";

// Public, read-only page for a published, active or completed challenge. No sign-in needed.
// "noindex" asks search engines not to list it: it is shared by link, not advertised.
export const metadata = {
  title: `Challenge · ${APP_NAME}`,
  robots: { index: false, follow: false },
};

type Props = { params: Promise<{ id: string }> };

export default function PublicChallengePage({ params }: Props) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-6 py-12">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-xl border-2 border-flow-ink bg-flow-yellow" aria-hidden />}>
        <PublicChallenge params={params} />
      </Suspense>
    </main>
  );
}

async function PublicChallenge({ params }: Props) {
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

  // The database function only answers for public challenges, so a draft, an archived or deleted
  // challenge and a made-up id all look the same: "not found".
  const { data, error } = await supabase.rpc("get_public_challenge", { p_id: id });
  if (error) {
    console.error("load public challenge failed", error.code);
    return (
      <p role="alert" className="rounded-xl border-2 border-flow-ink bg-flow-red p-5 text-white">
        We couldn&apos;t load this challenge. Reload the page to try again.
      </p>
    );
  }
  const challenge = parsePublicChallenge(data);
  if (!challenge) notFound();
  // Governance → Controls can stop new ideas for a whole workspace (the database refuses them too).
  const ideasOpen = (data as { ideas_open?: unknown } | null)?.ideas_open !== false;
  const status = toStatus(challenge.status);
  const closed = status === "completed" || isClosed(challenge.deadline, todayISO());
  const stage =
    status === "published"
      ? { label: "Opening soon", className: "bg-flow-blue text-white" }
      : closed
        ? { label: status === "completed" ? "Finished" : "Closed", className: "bg-flow-pink text-flow-ink" }
        : { label: "Open for ideas", className: "bg-flow-yellow text-flow-ink" };

  return (
    <>
      <header className="flex flex-col gap-3">
        <p className="text-sm font-black uppercase tracking-widest text-flow-red">
          Innovation challenge
          {challenge.program ? (
            <>
              {" · "}
              <Link href={programPath(challenge.program.id)} className="text-flow-blue normal-case tracking-normal hover:underline">
                Part of {challenge.program.name}
              </Link>
            </>
          ) : null}
        </p>
        <h1 className="font-display text-4xl font-black uppercase tracking-tight text-flow-ink">{challenge.title}</h1>
        <div className="flex flex-wrap items-center gap-3">
          <span className={`rounded-full border-2 border-flow-ink px-3 py-1 text-xs font-semibold ${stage.className}`}>
            {stage.label}
          </span>
          <span className="text-sm text-zinc-800">Deadline {formatDate(challenge.deadline)}</span>
          {formatSummary(challenge.audience, challenge.delivery) ? (
            <span className="rounded-full border-2 border-flow-ink bg-white px-3 py-1 text-xs font-semibold text-flow-ink">
              {formatSummary(challenge.audience, challenge.delivery)}
            </span>
          ) : null}
        </div>
        {challenge.venue || challenge.online_link ? (
          <dl className="flex flex-col gap-1 text-sm text-flow-ink">
            {challenge.venue ? (
              <div className="flex flex-wrap gap-x-2">
                <dt className="font-semibold">Venue:</dt>
                <dd>{challenge.venue}</dd>
              </div>
            ) : null}
            {challenge.online_link ? (
              <div className="flex flex-wrap gap-x-2">
                <dt className="font-semibold">Join online:</dt>
                <dd className="min-w-0 break-all">
                  <a href={challenge.online_link} target="_blank" rel="noopener noreferrer nofollow" className="text-flow-blue underline">
                    {challenge.online_link}
                  </a>
                </dd>
              </div>
            ) : null}
          </dl>
        ) : null}
      </header>

      {/* Each part is a dropdown that starts closed, so visitors see only the titles and open
          what they want to read. <details> is built into browsers: no JavaScript needed. */}
      <div className="flex flex-col gap-4">
        {challenge.brief ? (
          <Dropdown title="Brief">
            <p className="whitespace-pre-line text-flow-ink">{challenge.brief}</p>
          </Dropdown>
        ) : null}

        <Dropdown title="Business problem & Objectives">
          <dl className="flex flex-col gap-6">
            <Detail label="Business problem" value={challenge.business_problem} />
            <Detail label="Objectives" value={challenge.objectives} />
            <Detail label="Who can take part" value={challenge.target_participants} />
          </dl>
        </Dropdown>

        {challenge.eligibility || challenge.team_structure || challenge.submission_requirements ? (
          <Dropdown title="How to take part">
            <dl className="flex flex-col gap-6">
              {challenge.eligibility ? <Detail label="Eligibility" value={challenge.eligibility} /> : null}
              {challenge.team_structure ? <Detail label="Teams" value={challenge.team_structure} /> : null}
              {challenge.submission_requirements ? (
                <Detail label="What to submit" value={challenge.submission_requirements} />
              ) : null}
            </dl>
          </Dropdown>
        ) : null}

        {challenge.criteria.length > 0 ? (
          <Dropdown title="How entries are judged">
            <ul className="flex flex-col gap-2">
              {challenge.criteria.map((c, i) => (
                <li key={i} className="rounded-lg border-2 border-flow-ink bg-white p-3">
                  <p className="font-medium text-flow-ink">
                    {c.name} <span className="text-zinc-700">· {c.weight}%</span>
                  </p>
                  {c.description ? <p className="mt-1 text-sm text-zinc-800">{c.description}</p> : null}
                </li>
              ))}
            </ul>
          </Dropdown>
        ) : null}

        {challenge.phases.length > 0 ? (
          <Dropdown title="Timeline">
            <ol className="flex flex-col gap-2">
              {challenge.phases.map((p, i) => (
                <li key={i} className="rounded-lg border-2 border-flow-ink bg-white p-3">
                  <p className="font-medium text-flow-ink">{p.name}</p>
                  <p className="text-sm text-zinc-800">
                    {formatDate(p.starts_on)} – {formatDate(p.ends_on)}
                  </p>
                  {p.description ? <p className="mt-1 text-sm text-zinc-800">{p.description}</p> : null}
                </li>
              ))}
            </ol>
          </Dropdown>
        ) : null}
      </div>

      <section aria-labelledby="idea-heading" className="flex flex-col gap-4 border-t-4 border-flow-ink pt-6">
        <h2 id="idea-heading" className="font-display text-xl font-black uppercase text-flow-ink">
          Share your idea
        </h2>
        {status === "published" ? (
          <p className="rounded-xl border-2 border-flow-ink bg-white p-5 text-flow-ink">
            This challenge has been announced but isn&apos;t open for ideas yet. Come back to this page once it opens.
          </p>
        ) : status === "completed" ? (
          <p className="rounded-xl border-2 border-flow-ink bg-white p-5 text-flow-ink">
            This challenge has finished and is no longer taking ideas. Thank you to everyone who took part.
          </p>
        ) : closed ? (
          <p className="rounded-xl border-2 border-flow-ink bg-white p-5 text-flow-ink">
            Submissions for this challenge closed on {formatDate(challenge.deadline)}.
          </p>
        ) : !ideasOpen ? (
          <p className="rounded-xl border-2 border-flow-ink bg-white p-5 text-flow-ink">
            The organisers have paused new ideas for now. Please check back later.
          </p>
        ) : (
          <IdeaForm action={submitIdea.bind(null, id)} />
        )}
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

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-sm font-medium text-zinc-700">{label}</dt>
      <dd className="whitespace-pre-line text-flow-ink">{value}</dd>
    </div>
  );
}

"use client";

import { useActionState, useState, useTransition } from "react";
import { useFormStatus } from "react-dom";
import {
  ANNOUNCEMENT_FIELDS,
  KIT_FIELDS,
  KIT_HINTS,
  KIT_LABELS,
  KIT_LIMITS,
  PUBLIC_KIT_FIELDS,
  fillLink,
  type Kit,
  type KitField,
} from "@/lib/kit/schema";
import type { KitAiResult, KitState } from "./actions";

const inputClass =
  "w-full rounded-lg border-2 border-flow-ink bg-white px-3 py-2 text-sm text-flow-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-flow-ink aria-[invalid=true]:border-flow-red";
const smallButton =
  "rounded-lg border-2 border-flow-ink bg-white px-3 py-1.5 text-xs font-black uppercase text-flow-ink transition-colors hover:bg-flow-yellow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flow-ink disabled:cursor-wait disabled:opacity-60";

type Busy = "all" | KitField | "titles" | null;

function SaveButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-lg border-2 border-flow-ink bg-flow-yellow px-5 py-2.5 text-sm font-black uppercase text-flow-ink shadow-[3px_3px_0_0_#0d0d0d] transition-colors hover:bg-flow-orange focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flow-ink disabled:cursor-not-allowed disabled:opacity-60"
    >
      {pending ? "Saving…" : "Save kit"}
    </button>
  );
}

export function KitEditor({
  initial,
  title,
  shareUrl,
  save,
  aiDraft,
  applyTitle,
}: {
  initial: Kit;
  title: string;
  shareUrl: string;
  save: (prev: KitState, formData: FormData) => Promise<KitState>;
  // Present only when AI drafting is switched on.
  aiDraft?: () => Promise<KitAiResult>;
  applyTitle: (title: string) => Promise<{ error?: string }>;
}) {
  const [state, action] = useActionState(save, {} as KitState);
  const [kit, setKit] = useState<Kit>(initial);
  const [titles, setTitles] = useState<string[]>([]);
  const [currentTitle, setCurrentTitle] = useState(title);
  const [busy, setBusy] = useState<Busy>(null);
  const [, startTransition] = useTransition();
  const [aiMessage, setAiMessage] = useState<{ kind: "error" | "note"; text: string } | null>(null);
  const [copied, setCopied] = useState<KitField | null>(null);
  const errors = state.fieldErrors ?? {};
  const hasText = KIT_FIELDS.some((f) => kit[f].trim() !== "");

  // One AI call writes everything; "which" decides what we take from it.
  function generate(which: Busy) {
    if (!aiDraft || busy) return;
    if (which === "all" && hasText && !window.confirm("Replace everything in the kit with a fresh AI draft?")) return;
    setAiMessage(null);
    setBusy(which);
    startTransition(async () => {
      try {
        const result = await aiDraft();
        if (!result.ok) {
          setAiMessage({ kind: "error", text: result.error });
        } else if (which === "titles") {
          setTitles(result.draft.titles);
          setAiMessage(
            result.draft.titles.length
              ? { kind: "note", text: "Pick a title to use it, or keep yours." }
              : { kind: "error", text: "No new title ideas came back. Try again." },
          );
        } else if (which === "all") {
          setKit((k) => {
            const next = { ...k };
            for (const f of KIT_FIELDS) if (result.draft.kit[f]) next[f] = result.draft.kit[f];
            return next;
          });
          setTitles(result.draft.titles);
          setAiMessage({ kind: "note", text: "Draft ready. Read it through, change anything you like, then Save kit." });
        } else if (which) {
          const textFor = result.draft.kit[which];
          if (textFor) {
            setKit((k) => ({ ...k, [which]: textFor }));
            setAiMessage({ kind: "note", text: `New "${KIT_LABELS[which]}" ready. The rest is unchanged. Save when happy.` });
          } else {
            setAiMessage({ kind: "error", text: `The AI didn't write "${KIT_LABELS[which]}" this time. Try again.` });
          }
        }
      } catch {
        setAiMessage({ kind: "error", text: "The AI service didn't respond. Please try again in a moment." });
      } finally {
        setBusy(null);
      }
    });
  }

  function pickTitle(t: string) {
    startTransition(async () => {
      const r = await applyTitle(t);
      if (r.error) setAiMessage({ kind: "error", text: r.error });
      else {
        setCurrentTitle(t);
        setTitles((list) => list.filter((x) => x !== t));
        setAiMessage({ kind: "note", text: `Title changed to "${t}".` });
      }
    });
  }

  async function copy(f: KitField) {
    try {
      await navigator.clipboard.writeText(fillLink(kit[f], shareUrl));
      setCopied(f);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      setAiMessage({ kind: "error", text: "Couldn't copy automatically. Select the text and copy it yourself." });
    }
  }

  const field = (f: KitField, rows: number) => (
    <div key={f} className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={f} className="text-sm font-black uppercase text-flow-ink">
          {KIT_LABELS[f]}
        </label>
        <div className="flex gap-2">
          {ANNOUNCEMENT_FIELDS.includes(f) && kit[f].trim() !== "" ? (
            <button type="button" onClick={() => copy(f)} className={smallButton}>
              {copied === f ? "Copied!" : "Copy"}
            </button>
          ) : null}
          {aiDraft ? (
            <button type="button" onClick={() => generate(f)} disabled={busy !== null} className={smallButton}>
              {busy === f ? "Writing…" : kit[f].trim() ? "↻ Regenerate" : "✦ Write with AI"}
            </button>
          ) : null}
        </div>
      </div>
      <textarea
        id={f}
        name={f}
        rows={rows}
        maxLength={KIT_LIMITS[f]}
        value={kit[f]}
        onChange={(e) => setKit((k) => ({ ...k, [f]: e.target.value }))}
        aria-invalid={errors[f] ? true : undefined}
        aria-describedby={`${f}-hint`}
        className={inputClass}
      />
      <p id={`${f}-hint`} className={`text-xs ${errors[f] ? "text-red-700" : "text-zinc-700"}`}>
        {errors[f] ?? KIT_HINTS[f]}
      </p>
    </div>
  );

  return (
    <form action={action} className="flex flex-col gap-8">
      {aiDraft ? (
        <section className="flex flex-col gap-3 rounded-xl border-2 border-flow-ink bg-flow-yellow p-5">
          <h2 className="text-base font-bold text-flow-ink">Let AI write the kit</h2>
          <p className="text-sm text-flow-ink">
            Drafts every part below from your challenge, its format and brief, plus three title ideas. Or regenerate one
            part at a time with its own button. Nothing is saved until you press Save kit.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => generate("all")}
              disabled={busy !== null}
              aria-busy={busy === "all"}
              className="rounded-lg border-2 border-flow-ink bg-flow-ink px-3 py-1.5 text-sm font-bold text-white hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flow-ink disabled:cursor-wait disabled:opacity-70"
            >
              {busy === "all" ? "Writing your kit… (up to a minute)" : "✦ Draft the whole kit with AI"}
            </button>
            <button type="button" onClick={() => generate("titles")} disabled={busy !== null} className={smallButton}>
              {busy === "titles" ? "Thinking…" : "✦ Suggest titles"}
            </button>
          </div>
          <p className="text-xs text-flow-ink/80">
            Uses Google Gemini&apos;s free service, which may use what&apos;s sent to improve Google&apos;s products. Only
            this challenge&apos;s details, format and brief are sent.
          </p>
        </section>
      ) : null}

      {aiMessage ? (
        <p
          role={aiMessage.kind === "error" ? "alert" : "status"}
          className={`rounded-lg border-2 border-flow-ink bg-white px-3 py-2 text-sm ${aiMessage.kind === "error" ? "text-red-800" : "text-flow-ink"}`}
        >
          {aiMessage.text}
        </p>
      ) : null}

      {titles.length > 0 ? (
        <section aria-labelledby="titles-heading" className="flex flex-col gap-3 rounded-xl border-2 border-flow-ink bg-white p-4">
          <h2 id="titles-heading" className="text-sm font-black uppercase text-flow-ink">
            Title ideas <span className="font-medium normal-case text-zinc-700">(now: {currentTitle})</span>
          </h2>
          <ul className="flex flex-col gap-2">
            {titles.map((t) => (
              <li key={t} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border-2 border-dashed border-flow-ink p-2">
                <span className="font-bold text-flow-ink">{t}</span>
                <button type="button" onClick={() => pickTitle(t)} className={smallButton}>
                  Use this title
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <fieldset className="flex flex-col gap-5 rounded-2xl border-4 border-flow-ink bg-white p-5 shadow-[6px_6px_0_0_#0d0d0d]">
        <legend className="px-2 font-display text-lg font-black uppercase text-flow-ink">For participants</legend>
        <p className="text-sm text-zinc-800">Shown on the public challenge page once you&apos;ve saved them.</p>
        {PUBLIC_KIT_FIELDS.map((f) => field(f, 5))}
      </fieldset>

      <fieldset className="flex flex-col gap-5 rounded-2xl border-4 border-flow-ink bg-flow-cream p-5 shadow-[6px_6px_0_0_#0d0d0d]">
        <legend className="px-2 font-display text-lg font-black uppercase text-flow-ink">For you only</legend>
        <p className="text-sm text-zinc-800">
          Never shown publicly. Copy an announcement to send it; the challenge link is filled in for you.
        </p>
        {field("success_metrics", 5)}
        {ANNOUNCEMENT_FIELDS.map((f) => field(f, 6))}
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        <SaveButton />
        {state.message ? (
          <p role="status" className="text-sm font-medium text-flow-ink">
            {state.message}
          </p>
        ) : null}
      </div>
      {state.error ? (
        <p role="alert" className="rounded-lg border-2 border-flow-ink bg-flow-red px-3 py-2 text-sm text-white">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}

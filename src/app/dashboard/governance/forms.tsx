"use client";

import { useActionState, useState } from "react";
import { AI_DAILY_LIMIT_MAX, AI_MODEL_CHOICES, AI_MODEL_LABELS, CONTROLS, type OrgSettings } from "@/lib/governance";
import { ORG_NAME_MAX } from "@/lib/orgs/roles";
import type { GovState } from "./actions";

type FormAction = (previous: GovState, formData: FormData) => Promise<GovState>;

const input =
  "min-w-0 rounded-lg border-2 border-flow-ink bg-white px-3 py-2 text-flow-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flow-ink";
export const primary =
  "rounded-lg border-2 border-flow-ink bg-flow-yellow px-4 py-2 text-sm font-black uppercase text-flow-ink shadow-[3px_3px_0_0_#0d0d0d] hover:bg-flow-orange focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flow-ink disabled:opacity-60";

export function Feedback({ state }: { state: GovState }) {
  if (state.error) return <p role="alert" className="text-sm font-medium text-red-700">{state.error}</p>;
  if (state.message) return <p role="status" className="text-sm font-medium text-flow-ink">{state.message}</p>;
  return null;
}

// A labelled switch: a real checkbox styled as a pill, so it works with the keyboard and forms.
function Switch({ name, label, defaultChecked, hintOn, hintOff }: { name: string; label: string; defaultChecked: boolean; hintOn: string; hintOff: string }) {
  const [on, setOn] = useState(defaultChecked);
  return (
    <div className="flex items-start justify-between gap-4 border-b-2 border-dashed border-flow-ink/20 py-3 last:border-b-0">
      <div className="min-w-0">
        <label htmlFor={`sw-${name}`} className="font-black text-flow-ink">{label}</label>
        <p id={`sw-${name}-hint`} className="text-sm text-zinc-800">{on ? hintOn : hintOff}</p>
      </div>
      <input
        id={`sw-${name}`}
        name={name}
        type="checkbox"
        role="switch"
        checked={on}
        onChange={(e) => setOn(e.target.checked)}
        aria-describedby={`sw-${name}-hint`}
        className="peer mt-1 h-7 w-12 shrink-0 cursor-pointer appearance-none rounded-full border-2 border-flow-ink bg-zinc-200 transition-colors checked:bg-flow-green focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flow-ink"
        style={{ backgroundImage: "radial-gradient(circle, #0d0d0d 45%, transparent 47%)", backgroundSize: "24px 24px", backgroundRepeat: "no-repeat", backgroundPosition: on ? "right center" : "left center" }}
      />
    </div>
  );
}

export function ControlsForm({ settings, action }: { settings: OrgSettings; action: FormAction }) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="flex flex-col gap-2">
      {CONTROLS.map((c) => (
        <Switch key={c.key} name={c.key} label={c.label} defaultChecked={settings[c.key]} hintOn={c.on} hintOff={c.off} />
      ))}
      <div className="flex flex-wrap items-center gap-3 pt-2">
        <button type="submit" disabled={pending} className={primary}>{pending ? "Saving…" : "Save controls"}</button>
        <Feedback state={state} />
      </div>
    </form>
  );
}

export function AiSettingsForm({ settings, action }: { settings: OrgSettings; action: FormAction }) {
  const [state, formAction, pending] = useActionState(action, {});
  const [model, setModel] = useState(settings.ai_model);
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <Switch
        name="ai_enabled"
        label="AI drafting"
        defaultChecked={settings.ai_enabled}
        hintOn="Admins and organisers can draft plans and kits with AI."
        hintOff="AI buttons tell people it's switched off, and no challenge text is sent to Google."
      />
      <fieldset className="flex flex-col gap-2">
        <legend className="font-black text-flow-ink">AI model</legend>
        {AI_MODEL_CHOICES.map((m) => (
          <label key={m} className={`flex cursor-pointer items-start gap-3 rounded-xl border-2 border-flow-ink p-3 ${model === m ? "bg-flow-cream" : "bg-white"}`}>
            <input type="radio" name="ai_model" value={m} checked={model === m} onChange={() => setModel(m)} className="mt-1 accent-flow-ink" />
            <span>
              <span className="block font-black text-flow-ink">{AI_MODEL_LABELS[m].label}</span>
              <span className="block text-sm text-zinc-800">{AI_MODEL_LABELS[m].hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="ai-limit" className="font-black text-flow-ink">Daily AI limit</label>
        <input
          id="ai-limit"
          name="ai_daily_limit"
          type="number"
          inputMode="numeric"
          min={0}
          max={AI_DAILY_LIMIT_MAX}
          step={1}
          defaultValue={settings.ai_daily_limit}
          aria-describedby="ai-limit-hint"
          className={`${input} w-40`}
        />
        <p id="ai-limit-hint" className="text-sm text-zinc-800">
          AI requests this workspace may make per day (resets at midnight UTC). 0 stops AI for the day. Requests that reach Google count, including ones that fail.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={primary}>{pending ? "Saving…" : "Save AI settings"}</button>
        <Feedback state={state} />
      </div>
    </form>
  );
}

export function RenameForm({ name, action }: { name: string; action: FormAction }) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="flex flex-col gap-2">
      <label htmlFor="org-name" className="font-black text-flow-ink">Workspace name</label>
      <div className="flex flex-wrap gap-2">
        <input id="org-name" name="name" defaultValue={name} maxLength={ORG_NAME_MAX} required className={`${input} flex-1`} />
        <button type="submit" disabled={pending} className={primary}>{pending ? "Saving…" : "Save name"}</button>
      </div>
      <Feedback state={state} />
    </form>
  );
}

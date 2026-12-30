import { Suspense, type ReactNode } from "react";
import { GovernanceTabs } from "./tabs";

// Governance: who can do what, what the AI may do, and a record of everything that happened.
export default function GovernanceLayout({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-6 py-12">
      <header className="flex flex-col gap-3">
        <p className="w-fit -rotate-2 rounded-full border-2 border-flow-ink bg-flow-green px-3 py-1 text-xs font-black uppercase text-flow-ink shadow-[3px_3px_0_0_#0d0d0d]">
          Trust &amp; control
        </p>
        <h1 className="font-display text-4xl font-black uppercase tracking-tight text-flow-ink">Governance</h1>
        <p className="text-zinc-800">Who can do what, what the AI may do, and a record of everything that happened.</p>
        <Suspense fallback={<div aria-hidden className="h-10" />}>
          <GovernanceTabs />
        </Suspense>
      </header>
      {children}
    </main>
  );
}

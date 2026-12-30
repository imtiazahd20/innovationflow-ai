"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { GOVERNANCE_TABS, tabHref } from "@/lib/governance";

// The Governance tabs. The chosen workspace (?org=) carries over from tab to tab.
export function GovernanceTabs() {
  const pathname = usePathname();
  const org = useSearchParams().get("org");
  return (
    <nav aria-label="Governance" className="flex flex-wrap gap-2">
      {GOVERNANCE_TABS.map((tab) => {
        const active = tab.href === "/dashboard/governance" ? pathname === tab.href : pathname.startsWith(tab.href);
        return (
          <Link
            key={tab.id}
            href={tabHref(tab, org)}
            aria-current={active ? "page" : undefined}
            className={`rounded-full border-2 border-flow-ink px-4 py-1.5 text-sm font-black text-flow-ink shadow-[3px_3px_0_0_#0d0d0d] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flow-ink ${
              active ? "bg-flow-yellow" : "bg-white hover:bg-flow-cream"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}

// Event format: who a challenge is for (audience) and where it happens (location). The values
// match the database's CHECK rules (migration 20261205000000_event_formats.sql).

export const AUDIENCES = ["internal", "external", "university", "developer"] as const;
export type Audience = (typeof AUDIENCES)[number];

export const DELIVERY_MODES = ["in_person", "virtual", "hybrid"] as const;
export type DeliveryMode = (typeof DELIVERY_MODES)[number];

export const AUDIENCE_LABELS: Record<Audience, string> = {
  internal: "Internal (our own people)",
  external: "External (open to the public)",
  university: "University (students and academics)",
  developer: "Developer (hackathon for builders)",
};

// Short form for badges and summaries.
export const AUDIENCE_SHORT: Record<Audience, string> = {
  internal: "Internal",
  external: "External",
  university: "University",
  developer: "Developer",
};

export const DELIVERY_LABELS: Record<DeliveryMode, string> = {
  in_person: "In person",
  virtual: "Virtual",
  hybrid: "Hybrid (in person and online)",
};

export const DELIVERY_SHORT: Record<DeliveryMode, string> = {
  in_person: "In person",
  virtual: "Virtual",
  hybrid: "Hybrid",
};

// A sensible starting point for each audience, shown as a hint and used to fill an empty
// "Target participants" field when the audience is picked.
export const AUDIENCE_DEFAULTS: Record<Audience, { participants: string; tip: string }> = {
  internal: {
    participants: "Employees across all teams and departments",
    tip: "Mix departments in each team, and give people protected time to take part.",
  },
  external: {
    participants: "Anyone interested: customers, partners, startups and the public",
    tip: "Be clear about eligibility, prizes and who owns the ideas submitted.",
  },
  university: {
    participants: "Students and academic staff, working in teams of 2 to 5",
    tip: "Align dates with the academic calendar and offer a mentor per team.",
  },
  developer: {
    participants: "Software developers, designers and data scientists",
    tip: "Share APIs, data sets and judging rules up front; working demos score best.",
  },
};

export const DELIVERY_HINTS: Record<DeliveryMode, string> = {
  in_person: "Add the venue. It is shown on the public page.",
  virtual: "Add the online link (for example a video call or Discord). It is shown on the public page.",
  hybrid: "Add both the venue and the online link. Both are shown on the public page.",
};

export function isAudience(v: unknown): v is Audience {
  return typeof v === "string" && (AUDIENCES as readonly string[]).includes(v);
}

export function isDeliveryMode(v: unknown): v is DeliveryMode {
  return typeof v === "string" && (DELIVERY_MODES as readonly string[]).includes(v);
}

export function needsVenue(mode: DeliveryMode): boolean {
  return mode === "in_person" || mode === "hybrid";
}

export function needsLink(mode: DeliveryMode): boolean {
  return mode === "virtual" || mode === "hybrid";
}

// "University · Virtual", "Internal", or null when nothing is set (older challenges).
export function formatSummary(audience: unknown, delivery: unknown): string | null {
  const parts = [
    isAudience(audience) ? AUDIENCE_SHORT[audience] : null,
    isDeliveryMode(delivery) ? DELIVERY_SHORT[delivery] : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

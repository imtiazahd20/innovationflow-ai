import { describe, expect, it } from "vitest";
import {
  KIT_FIELDS,
  KIT_HINTS,
  KIT_LABELS,
  KIT_LIMITS,
  KIT_SCHEMA,
  LINK_PLACEHOLDER,
  buildKitPrompt,
  fillLink,
  normalizeKit,
  parseKitForm,
} from "./schema";

const form = (o: Record<string, string>) => ({ get: (k: string) => o[k] });

describe("challenge kit rules", () => {
  it("has a label, hint and limit for every field, and the AI is asked for all of them", () => {
    for (const f of KIT_FIELDS) {
      expect(KIT_LABELS[f]).toBeTruthy();
      expect(KIT_HINTS[f]).toBeTruthy();
      expect(KIT_LIMITS[f]).toBeGreaterThan(0);
      expect(KIT_SCHEMA.required).toContain(f);
    }
  });

  it("saves trimmed text and stores empty fields as none", () => {
    const r = parseKitForm(form({ eligibility: "  All staff  ", team_structure: "" }));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.eligibility).toBe("All staff");
      expect(r.value.team_structure).toBeNull();
      expect(r.value.announcement_results).toBeNull();
    }
  });

  it("refuses text over the limit", () => {
    const r = parseKitForm(form({ eligibility: "x".repeat(3001) }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.eligibility).toMatch(/at most 3000/);
  });

  it("puts the real link into announcements", () => {
    expect(fillLink(`Join here: ${LINK_PLACEHOLDER}. Again: ${LINK_PLACEHOLDER}`, "https://x.example/c/1")).toBe(
      "Join here: https://x.example/c/1. Again: https://x.example/c/1",
    );
  });
});

describe("AI kit prompt and clean-up", () => {
  const basics = {
    title: "Greener offices",
    business_problem: "Energy bills keep rising.",
    objectives: "Cut energy use by 15%",
    target_participants: "All staff",
    deadline: "2027-01-31",
    audience: "internal",
    delivery: "hybrid",
    venue: "Head office",
  };

  it("includes the challenge and its format, fenced as data", () => {
    const p = buildKitPrompt(basics, "2026-12-14", "31 Jan 2027");
    expect(p).toContain("<challenge>");
    expect(p).toContain("Audience: Internal");
    expect(p).toContain("Location: Hybrid");
    expect(p).toContain("Venue: Head office");
    expect(p).toContain("31 Jan 2027");
  });

  it("keeps good text, trims long text and drops duplicate or repeated titles", () => {
    const d = normalizeKit(
      {
        titles: ["Greener offices", "  Power Down, Save Up  ", "power down, save up", "Watt Next?", "OK", "Kill the Standby"],
        eligibility: "  All permanent staff and contractors.  ",
        success_metrics: "x".repeat(5000),
        announcement_launch: 42,
      },
      "Greener offices",
    );
    expect(d?.titles).toEqual(["Power Down, Save Up", "Watt Next?", "Kill the Standby"]);
    expect(d?.kit.eligibility).toBe("All permanent staff and contractors.");
    expect(d?.kit.success_metrics.length).toBe(3000);
    expect(d?.kit.announcement_launch).toBe("");
  });

  it("gives up when nothing usable came back", () => {
    expect(normalizeKit({ titles: [], eligibility: "ok" }, "T")).toBeNull();
    expect(normalizeKit(null, "T")).toBeNull();
  });
});

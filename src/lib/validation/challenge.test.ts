import { describe, expect, it } from "vitest";
import { parseChallengeForm, todayISO } from "./challenge";

const TODAY = "2026-10-30";

function form(values: Record<string, string>) {
  return { get: (name: string) => (name in values ? values[name] : null) };
}

const valid = {
  title: "Cut delivery delays",
  business_problem: "Late deliveries are costing us customers.",
  objectives: "Reduce delays by 20%",
  target_participants: "Operations staff",
  deadline: "2026-12-01",
  audience: "internal",
  delivery: "in_person",
  venue: "Head office, 3rd floor",
  online_link: "",
};
// What a valid form becomes once checked: an empty link means "none".
const validOut = { ...valid, online_link: null };

describe("parseChallengeForm", () => {
  it("accepts a complete, valid challenge and trims whitespace", () => {
    const result = parseChallengeForm(form({ ...valid, title: "  Cut delivery delays  " }), TODAY);
    expect(result).toEqual({ ok: true, value: validOut });
  });

  it("accepts a deadline of today", () => {
    expect(parseChallengeForm(form({ ...valid, deadline: TODAY }), TODAY).ok).toBe(true);
  });

  it("asks for every empty field", () => {
    const result = parseChallengeForm(form({}), TODAY);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(Object.keys(result.errors).sort()).toEqual(
        ["audience", "business_problem", "deadline", "delivery", "objectives", "target_participants", "title"],
      );
      expect(result.errors.title).toMatch(/enter a title/i);
      expect(result.errors.deadline).toMatch(/pick a deadline/i);
    }
  });

  it("treats whitespace-only text as empty", () => {
    const result = parseChallengeForm(form({ ...valid, title: "     " }), TODAY);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.title).toMatch(/enter a title/i);
  });

  it("enforces minimum lengths", () => {
    const result = parseChallengeForm(
      form({ ...valid, title: "ab", business_problem: "too short" }),
      TODAY,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.title).toMatch(/at least 3/);
      expect(result.errors.business_problem).toMatch(/at least 10/);
    }
  });

  it("enforces maximum lengths", () => {
    const result = parseChallengeForm(form({ ...valid, title: "x".repeat(201) }), TODAY);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.title).toMatch(/at most 200/);
  });

  it("rejects past, impossible and badly formatted dates", () => {
    const past = parseChallengeForm(form({ ...valid, deadline: "2026-10-29" }), TODAY);
    expect(past.ok).toBe(false);
    if (!past.ok) expect(past.errors.deadline).toMatch(/in the past/i);

    for (const deadline of ["2026-02-30", "2026-13-01", "30/11/2026", "tomorrow"]) {
      const result = parseChallengeForm(form({ ...valid, deadline }), TODAY);
      expect(result.ok, deadline).toBe(false);
      if (!result.ok) expect(result.errors.deadline, deadline).toMatch(/valid date/i);
    }
  });

  it("ignores unknown fields, so a forged owner_id never reaches the database", () => {
    const result = parseChallengeForm(form({ ...valid, owner_id: "someone-else" }), TODAY);
    expect(result.ok).toBe(true);
    if (result.ok) expect(Object.keys(result.value)).not.toContain("owner_id");
  });
});

describe("event format", () => {
  it("refuses unknown audiences and locations", () => {
    const r = parseChallengeForm(form({ ...valid, audience: "everyone", delivery: "moon" }), TODAY);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.audience).toMatch(/who the challenge is for/);
      expect(r.errors.delivery).toMatch(/where it happens/);
    }
  });

  it("needs a full https:// address for the online link", () => {
    for (const bad of ["zoom.us/j/123", "http://example.com/call", "javascript:alert(1)"]) {
      const r = parseChallengeForm(form({ ...valid, delivery: "virtual", online_link: bad }), TODAY);
      expect(r.ok, bad).toBe(false);
      if (!r.ok) expect(r.errors.online_link).toMatch(/https:\/\//);
    }
    const ok = parseChallengeForm(form({ ...valid, delivery: "virtual", online_link: "https://meet.example.com/abc" }), TODAY);
    expect(ok.ok).toBe(true);
  });

  it("keeps only what fits the location", () => {
    const virtual = parseChallengeForm(
      form({ ...valid, delivery: "virtual", venue: "Old venue", online_link: "https://meet.example.com/abc" }),
      TODAY,
    );
    expect(virtual.ok && virtual.value.venue).toBeNull();
    expect(virtual.ok && virtual.value.online_link).toBe("https://meet.example.com/abc");

    const inPerson = parseChallengeForm(form({ ...valid, online_link: "https://meet.example.com/abc" }), TODAY);
    expect(inPerson.ok && inPerson.value.online_link).toBeNull();

    const hybrid = parseChallengeForm(form({ ...valid, delivery: "hybrid", online_link: "https://meet.example.com/abc" }), TODAY);
    expect(hybrid.ok && hybrid.value).toMatchObject({ venue: "Head office, 3rd floor", online_link: "https://meet.example.com/abc" });
  });

  it("limits the venue length", () => {
    const r = parseChallengeForm(form({ ...valid, venue: "x".repeat(201) }), TODAY);
    expect(r.ok).toBe(false);
  });
});

describe("todayISO", () => {
  it("formats a date as YYYY-MM-DD", () => {
    expect(todayISO(new Date("2026-10-30T23:59:59Z"))).toBe("2026-10-30");
  });
});

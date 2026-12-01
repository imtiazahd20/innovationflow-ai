import { describe, expect, it } from "vitest";
import { formatProgramDates, parseProgramForm, parsePublicProgram, programPath } from "./schema";

const form = (o: Record<string, string>) => ({ get: (k: string) => o[k] });
const good = { name: "Innovation Week 2027", description: "Five days of ideas.", starts_on: "2027-01-10", ends_on: "2027-01-15" };

describe("parseProgramForm", () => {
  it("accepts a full programme and trims it", () => {
    const r = parseProgramForm(form({ ...good, name: "  Innovation Week 2027  " }));
    expect(r).toEqual({ ok: true, value: good });
  });

  it("treats empty description and dates as none", () => {
    const r = parseProgramForm(form({ name: "Hack Days", description: " ", starts_on: "", ends_on: "" }));
    expect(r).toEqual({ ok: true, value: { name: "Hack Days", description: null, starts_on: null, ends_on: null } });
  });

  it("explains each problem on its field", () => {
    const r = parseProgramForm(form({ name: "ab", description: "x".repeat(2001), starts_on: "2027-02-30", ends_on: "" }));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.name).toMatch(/at least 3/);
      expect(r.errors.description).toMatch(/at most 2000/);
      expect(r.errors.starts_on).toMatch(/valid date/);
    }
  });

  it("refuses an end before the start", () => {
    const r = parseProgramForm(form({ ...good, ends_on: "2027-01-09" }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.ends_on).toMatch(/before the start/);
  });
});

describe("formatProgramDates", () => {
  it("reads naturally for every combination", () => {
    expect(formatProgramDates("2027-01-10", "2027-01-15")).toBe("10 Jan 2027 – 15 Jan 2027");
    expect(formatProgramDates("2027-01-10", "2027-01-10")).toBe("10 Jan 2027");
    expect(formatProgramDates("2027-01-10", null)).toBe("From 10 Jan 2027");
    expect(formatProgramDates(null, "2027-01-15")).toBe("Until 15 Jan 2027");
    expect(formatProgramDates(null, null)).toBeNull();
  });
});

describe("parsePublicProgram", () => {
  it("accepts the database's answer and an empty challenge list", () => {
    const p = parsePublicProgram({ id: "p1", name: "Week", description: null, starts_on: null, ends_on: null, challenges: null });
    expect(p?.challenges).toEqual([]);
  });

  it("rejects a malformed answer", () => {
    expect(parsePublicProgram({ id: "p1" })).toBeNull();
    expect(parsePublicProgram(null)).toBeNull();
  });
});

it("builds the public path", () => {
  expect(programPath("abc")).toBe("/p/abc");
});

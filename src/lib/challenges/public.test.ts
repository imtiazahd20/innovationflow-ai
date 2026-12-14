import { describe, expect, it } from "vitest";
import { parsePublicChallenge, sharePath } from "./public";

const good = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "T",
  business_problem: "p",
  objectives: "o",
  target_participants: "t",
  deadline: "2026-12-01",
  brief: null,
  criteria: [{ name: "Impact", description: null, weight: 100 }],
  phases: [{ name: "Build", description: null, starts_on: "2026-11-01", ends_on: "2026-11-05" }],
};

describe("parsePublicChallenge", () => {
  it("accepts the expected shape", () => {
    expect(parsePublicChallenge(good)?.title).toBe("T");
  });
  it("rejects null, junk and missing fields", () => {
    expect(parsePublicChallenge(null)).toBeNull();
    expect(parsePublicChallenge("x")).toBeNull();
    expect(parsePublicChallenge({ ...good, criteria: undefined })).toBeNull();
  });
});

it("reads the event format, or none", () => {
  const f = parsePublicChallenge({ ...good, audience: "developer", delivery: "virtual", venue: null, online_link: "https://x.example" });
  expect(f).toMatchObject({ audience: "developer", delivery: "virtual", venue: null, online_link: "https://x.example" });
  expect(parsePublicChallenge(good)).toMatchObject({ audience: null, delivery: null, venue: null, online_link: null });
});

it("reads the participant parts of the kit, or none", () => {
  const k = parsePublicChallenge({ ...good, eligibility: "All staff", team_structure: null, submission_requirements: "- A summary" });
  expect(k).toMatchObject({ eligibility: "All staff", team_structure: null, submission_requirements: "- A summary" });
  expect(parsePublicChallenge(good)).toMatchObject({ eligibility: null, team_structure: null, submission_requirements: null });
});

it("reads the programme when there is one", () => {
  expect(parsePublicChallenge({ ...good, program: { id: "p1", name: "Week" } })?.program).toEqual({ id: "p1", name: "Week" });
  expect(parsePublicChallenge({ ...good, program: null })?.program).toBeNull();
  expect(parsePublicChallenge(good)?.program).toBeNull();
});

it("reads the status, treating an answer without one as open for ideas", () => {
  expect(parsePublicChallenge({ ...good, status: "completed" })?.status).toBe("completed");
  expect(parsePublicChallenge(good)?.status).toBe("active");
});

it("builds the share path", () => {
  expect(sharePath("abc")).toBe("/c/abc");
});

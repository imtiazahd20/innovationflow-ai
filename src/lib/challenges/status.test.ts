import { describe, expect, it } from "vitest";
import {
  CHALLENGE_STATUSES,
  STATUS_ACTIONS,
  STATUS_BADGE,
  STATUS_HINTS,
  STATUS_LABELS,
  acceptsIdeas,
  isChallengeStatus,
  isPublicStatus,
  statusChangeBlocker,
  toStatus,
} from "./status";

describe("challenge statuses", () => {
  it("lists the five statuses in lifecycle order", () => {
    expect(CHALLENGE_STATUSES).toEqual(["draft", "published", "active", "completed", "archived"]);
  });

  it("has a label, hint, badge and action for every status", () => {
    for (const s of CHALLENGE_STATUSES) {
      expect(STATUS_LABELS[s]).toBeTruthy();
      expect(STATUS_HINTS[s]).toBeTruthy();
      expect(STATUS_BADGE[s]).toBeTruthy();
      expect(STATUS_ACTIONS[s]).toBeTruthy();
    }
  });

  it("recognises only known statuses and treats anything else as a draft", () => {
    expect(isChallengeStatus("active")).toBe(true);
    expect(isChallengeStatus("paused")).toBe(false);
    expect(isChallengeStatus(undefined)).toBe(false);
    expect(toStatus("completed")).toBe("completed");
    expect(toStatus("Published")).toBe("draft");
  });

  // Mirrors challenge_is_public() and challenge_accepts_ideas() in the database.
  it("matches the database: public page and idea rules", () => {
    expect(CHALLENGE_STATUSES.filter(isPublicStatus)).toEqual(["published", "active", "completed"]);
    expect(CHALLENGE_STATUSES.filter(acceptsIdeas)).toEqual(["active"]);
  });

  it("needs a brief before the page goes public", () => {
    expect(statusChangeBlocker("active", "")).toMatch(/brief/i);
    expect(statusChangeBlocker("published", "   ")).toMatch(/brief/i);
    expect(statusChangeBlocker("completed", null)).toMatch(/brief/i);
    expect(statusChangeBlocker("active", "A real brief")).toBeNull();
    expect(statusChangeBlocker("archived", "")).toBeNull();
    expect(statusChangeBlocker("draft", undefined)).toBeNull();
  });
});

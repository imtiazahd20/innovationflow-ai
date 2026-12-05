import { describe, expect, it } from "vitest";
import {
  AUDIENCES,
  AUDIENCE_DEFAULTS,
  AUDIENCE_LABELS,
  DELIVERY_HINTS,
  DELIVERY_LABELS,
  DELIVERY_MODES,
  formatSummary,
  isAudience,
  isDeliveryMode,
  needsLink,
  needsVenue,
} from "./format";

describe("event format", () => {
  it("has labels, hints and defaults for every option", () => {
    for (const a of AUDIENCES) {
      expect(AUDIENCE_LABELS[a]).toBeTruthy();
      expect(AUDIENCE_DEFAULTS[a].participants.length).toBeGreaterThanOrEqual(3);
      expect(AUDIENCE_DEFAULTS[a].participants.length).toBeLessThanOrEqual(1000);
    }
    for (const d of DELIVERY_MODES) {
      expect(DELIVERY_LABELS[d]).toBeTruthy();
      expect(DELIVERY_HINTS[d]).toBeTruthy();
    }
  });

  it("covers the six formats in the plan", () => {
    expect([...AUDIENCES, ...DELIVERY_MODES]).toEqual(
      expect.arrayContaining(["internal", "external", "university", "developer", "virtual", "hybrid"]),
    );
  });

  it("knows which details each location needs", () => {
    expect(DELIVERY_MODES.filter(needsVenue)).toEqual(["in_person", "hybrid"]);
    expect(DELIVERY_MODES.filter(needsLink)).toEqual(["virtual", "hybrid"]);
  });

  it("recognises only known values", () => {
    expect(isAudience("university")).toBe(true);
    expect(isAudience("students")).toBe(false);
    expect(isDeliveryMode("hybrid")).toBe(true);
    expect(isDeliveryMode(null)).toBe(false);
  });

  it("summarises the format, or nothing for older challenges", () => {
    expect(formatSummary("university", "virtual")).toBe("University · Virtual");
    expect(formatSummary("internal", null)).toBe("Internal");
    expect(formatSummary(null, "hybrid")).toBe("Hybrid");
    expect(formatSummary(null, undefined)).toBeNull();
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BACKUP_MODEL, DEFAULT_MODEL } from "./gemini";
import { governedGenerate } from "./governed";

const request = { system: "sys", prompt: "hello", schema: { type: "object" } };
const ORG = "3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b90";

// A pretend Supabase client: ai_preflight answers with `preflight`, record_ai_use is captured.
function fakeSupabase(preflight: { data: unknown; error: unknown }) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const client = {
    rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args });
      return fn === "ai_preflight" ? preflight : { data: null, error: null };
    }),
  };
  return { client: client as unknown as Parameters<typeof governedGenerate>[0], calls };
}

const answer = () =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });

beforeEach(() => {
  vi.stubEnv("GEMINI_API_KEY", "test-key");
  vi.stubEnv("GEMINI_MODEL", "");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("governedGenerate", () => {
  it("uses the workspace's model and records the result", async () => {
    const fetch = vi.fn().mockResolvedValue(answer());
    vi.stubGlobal("fetch", fetch);
    const { client, calls } = fakeSupabase({ data: { allowed: true, reason: null, model: "light", used_today: 3, limit: 100 }, error: null });

    const result = await governedGenerate(client, ORG, "plan", request);
    expect(result).toEqual({ ok: true, data: { ok: true }, model: BACKUP_MODEL });
    expect(String(fetch.mock.calls[0][0])).toContain(BACKUP_MODEL);
    const record = calls.find((c) => c.fn === "record_ai_use")!;
    expect(record.args).toMatchObject({ p_org: ORG, p_feature: "plan", p_model: BACKUP_MODEL, p_outcome: "ok" });
  });

  it("refuses without calling Google when AI is switched off or over the limit", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    for (const reason of ["disabled", "limit"] as const) {
      const { client, calls } = fakeSupabase({ data: { allowed: false, reason, model: "auto", used_today: 100, limit: 100 }, error: null });
      expect(await governedGenerate(client, ORG, "kit", request)).toEqual({ ok: false, error: reason });
      expect(calls.find((c) => c.fn === "record_ai_use")!.args).toMatchObject({ p_outcome: reason, p_model: null });
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it("works as before when the Governance database change isn't applied yet", async () => {
    const fetch = vi.fn().mockResolvedValue(answer());
    vi.stubGlobal("fetch", fetch);
    const { client, calls } = fakeSupabase({ data: null, error: { code: "PGRST202" } });
    const result = await governedGenerate(client, ORG, "plan", request);
    expect(result).toEqual({ ok: true, data: { ok: true }, model: DEFAULT_MODEL });
    expect(calls.some((c) => c.fn === "record_ai_use")).toBe(false);
  });
});

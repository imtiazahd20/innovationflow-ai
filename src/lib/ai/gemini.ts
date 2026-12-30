// Talks to Google's Gemini API (free tier) and asks for an answer shaped like a JSON
// schema. Only server code may import this file: it reads GEMINI_API_KEY, which must
// never reach the browser (so it must NOT start with NEXT_PUBLIC_).
//
// Free-tier note: Google may use what is sent on the free tier to improve its products,
// so only the challenge text the owner typed is sent, never personal data.

const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

// Both are free-tier models. The second is a lighter backup with more generous limits,
// used when the first is busy or out of free quota.
export const DEFAULT_MODEL = "gemini-3.6-flash";
export const BACKUP_MODEL = "gemini-3.5-flash-lite";

// A full plan draft took about 27 seconds on the free tier when tested. The main model gets
// up to 35 seconds; if it hangs, the backup model gets the rest of a 75-second budget, so a
// slow day costs the user one wait instead of two.
const PRIMARY_TIMEOUT_MS = 35_000;
const TOTAL_BUDGET_MS = 75_000;
// Free models often return 503 ("high demand") for a few seconds at a time. When both models
// fail that way, wait briefly and try them once more.
export const RETRY_PAUSE_MS = 1_500;
const MIN_ATTEMPT_MS = 8_000;

export type GeminiError =
  | "not-configured" // no API key set
  | "quota" // free limit reached (HTTP 429)
  | "blocked" // Gemini refused to answer, or the answer was empty
  | "bad-response" // the answer wasn't valid JSON
  | "unavailable" // network problem, timeout, or Gemini error
  | "bad-key"; // Google rejected the API key (invalid, expired or restricted)

export type GeminiResult = { ok: true; data: unknown; model: string } | { ok: false; error: GeminiError };

type Request = {
  system: string;
  prompt: string;
  schema: Record<string, unknown>;
};

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

// Which models a workspace's "AI model" setting allows, in the order they are tried.
//   auto   the main model, falling back to the light one when it's busy (the default)
//   main   only the main model
//   light  only the light model (faster, more generous free limits)
export type ModelChoice = "auto" | "main" | "light";

export function modelsFor(choice: ModelChoice = "auto"): string[] {
  const preferred = process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
  if (choice === "light") return [BACKUP_MODEL];
  if (choice === "main") return [preferred];
  return preferred === BACKUP_MODEL ? [preferred] : [preferred, BACKUP_MODEL];
}

export async function generateJson(request: Request, choice: ModelChoice = "auto"): Promise<GeminiResult> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return { ok: false, error: "not-configured" };

  const models = modelsFor(choice);

  const deadline = Date.now() + TOTAL_BUDGET_MS;
  let last: GeminiResult = { ok: false, error: "unavailable" };
  for (let round = 0; round < 2; round++) {
    if (round > 0) {
      // A second round only helps when the models were busy or unreachable; quota stays used up.
      if (last.ok || last.error !== "unavailable") return last;
      if (deadline - Date.now() < RETRY_PAUSE_MS + MIN_ATTEMPT_MS) return last;
      await new Promise((resolve) => setTimeout(resolve, RETRY_PAUSE_MS));
    }
    for (const [i, model] of models.entries()) {
      const remaining = deadline - Date.now();
      if (remaining < MIN_ATTEMPT_MS) return last;
      const timeout = i === 0 && models.length > 1 ? Math.min(PRIMARY_TIMEOUT_MS, remaining) : remaining;
      last = await callModel(model, key, request, timeout);
      // Only switch to the backup model when the first one is busy, out of quota or missing.
      // A refusal or a malformed answer would most likely repeat, so we stop there.
      if (last.ok || (last.error !== "quota" && last.error !== "unavailable")) return last;
    }
  }
  return last;
}

async function callModel(model: string, key: string, request: Request, timeoutMs: number): Promise<GeminiResult> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: request.system }] },
        contents: [{ role: "user", parts: [{ text: request.prompt }] }],
        generationConfig: {
          temperature: 0.7,
          // Tested against the live API: these two fields return JSON matching the schema.
          responseMimeType: "application/json",
          responseJsonSchema: request.schema,
        },
      }),
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
  } catch (error) {
    console.error("gemini request failed", model, error instanceof Error ? error.name : "unknown");
    return { ok: false, error: "unavailable" };
  }

  if (response.status === 429) return { ok: false, error: "quota" };
  // 503 = "model experiencing high demand": reported as unavailable so the backup model is tried.
  if (!response.ok) {
    const reason = await errorReason(response);
    // Log Google's short error code and reason only, never the request or the full body.
    console.error("gemini error status", model, response.status, reason.status, reason.message);
    if (reason.keyProblem) return { ok: false, error: "bad-key" };
    return { ok: false, error: "unavailable" };
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { ok: false, error: "bad-response" };
  }

  const text = extractText(body);
  if (!text) return { ok: false, error: "blocked" };
  try {
    return { ok: true, data: JSON.parse(text), model };
  } catch {
    return { ok: false, error: "bad-response" };
  }
}

// Google's error replies look like { error: { code, status, message, details: [{ reason }] } }.
// Returns the short status, a clipped one-line message, and whether the key itself is the problem.
export async function errorReason(response: Response): Promise<{ status: string; message: string; keyProblem: boolean }> {
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // Not JSON: nothing more to learn.
  }
  return describeError(body);
}

export function describeError(body: unknown): { status: string; message: string; keyProblem: boolean } {
  const error = (body as { error?: { status?: unknown; message?: unknown; details?: unknown } })?.error;
  const status = typeof error?.status === "string" ? error.status : "";
  const message = typeof error?.message === "string" ? error.message.replace(/\s+/g, " ").slice(0, 200) : "";
  const reasons = Array.isArray(error?.details)
    ? error.details.map((d) => (typeof (d as { reason?: unknown })?.reason === "string" ? (d as { reason: string }).reason : ""))
    : [];
  const keyProblem =
    reasons.some((r) => /API_KEY/.test(r)) || /api key (not valid|expired|is invalid)|API_KEY_INVALID/i.test(message);
  return { status, message, keyProblem };
}

// Pulls the answer text out of Gemini's reply: candidates[0].content.parts[*].text.
export function extractText(body: unknown): string | null {
  const candidates = (body as { candidates?: unknown })?.candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) return null;
  const parts = (candidates[0] as { content?: { parts?: unknown } })?.content?.parts;
  if (!Array.isArray(parts)) return null;
  const text = parts
    .map((p) => (typeof (p as { text?: unknown })?.text === "string" ? (p as { text: string }).text : ""))
    .join("")
    .trim();
  return text === "" ? null : stripCodeFence(text);
}

// Some models wrap JSON in ```json ... ``` even when asked not to.
function stripCodeFence(text: string): string {
  const match = /^```(?:json)?\s*([\s\S]*?)\s*```$/.exec(text);
  return match ? match[1] : text;
}

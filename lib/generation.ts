import { assembleDraft, MetadataValidationError, parseBriefInput, parseGeneratedFields } from "./metadata.ts";
import { DEFAULT_MODEL, generateWithProvider, ProviderError } from "./provider.ts";

export const MAX_REQUEST_BYTES = 24_576;
export const BODY_TIMEOUT_MS = 10_000;

export class RequestError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

type Environment = { GEMINI_API_KEY?: unknown; GEMINI_MODEL?: unknown };
type Gate = { acquire: (fingerprint: string) => () => void };
type Dependencies = {
  transport?: typeof fetch;
  now?: () => number;
  requestId?: () => string;
  gate?: Gate;
  timeoutMs?: number;
  bodyTimeoutMs?: number;
};

export function getConfiguration(environment: Environment) {
  const rawModel = typeof environment.GEMINI_MODEL === "string" ? environment.GEMINI_MODEL.trim() : "";
  const model = rawModel || DEFAULT_MODEL;
  const apiKey = typeof environment.GEMINI_API_KEY === "string" ? environment.GEMINI_API_KEY.trim() : "";
  const validModel = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,119}$/u.test(model);
  return { apiKey, model: validModel ? model : DEFAULT_MODEL, configured: Boolean(apiKey) && validModel };
}

/** These caps apply to a single Worker instance, not globally across deployments. */
export function createGenerationGate(options: {
  maxRequests?: number;
  maxConcurrent?: number;
  windowMs?: number;
  now?: () => number;
} = {}): Gate {
  const starts: number[] = [];
  const active = new Set<string>();
  const now = options.now ?? Date.now;
  const maxRequests = options.maxRequests ?? 8;
  const maxConcurrent = options.maxConcurrent ?? 2;
  const windowMs = options.windowMs ?? 60_000;
  return {
    acquire(fingerprint: string) {
      const current = now();
      while (starts.length && current - starts[0] >= windowMs) starts.shift();
      if (active.has(fingerprint)) throw new RequestError("REQUEST_IN_FLIGHT", "This brief is already being generated. Wait for the current draft.", 409);
      if (active.size >= maxConcurrent) throw new RequestError("SERVER_BUSY", "The studio is generating other drafts. Try again in a moment.", 429);
      if (starts.length >= maxRequests) throw new RequestError("RATE_LIMITED", "The studio has reached its short-term generation limit. Try again in a minute.", 429);
      starts.push(current);
      active.add(fingerprint);
      return () => { active.delete(fingerprint); };
    },
  };
}

const defaultGate = createGenerationGate();

export function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...(status === 429 ? { "Retry-After": "60" } : {}),
    },
  });
}

export function handleStatus(environment: Environment): Response {
  const { configured, model } = getConfiguration(environment);
  return jsonResponse({ configured, model });
}

export function checkRequest(request: Request) {
  if (request.method !== "POST") throw new RequestError("METHOD_NOT_ALLOWED", "Use POST to generate a draft.", 405);
  const origin = request.headers.get("origin");
  const requestOrigin = new URL(request.url).origin;
  if (!origin || origin !== requestOrigin || request.headers.get("sec-fetch-site") === "cross-site") {
    throw new RequestError("ORIGIN_NOT_ALLOWED", "Open the studio and generate your draft from there.", 403);
  }
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new RequestError("UNSUPPORTED_CONTENT_TYPE", "Send the creative brief as JSON.", 415);
  }
  const contentLength = request.headers.get("content-length");
  if (contentLength && (!/^\d+$/u.test(contentLength) || Number(contentLength) > MAX_REQUEST_BYTES)) {
    throw new RequestError("REQUEST_TOO_LARGE", "The brief is too large. Shorten it and try again.", 413);
  }
}

export async function readRequestJson(request: Request, timeoutMs: number): Promise<unknown> {
  if (!request.body) throw new RequestError("INVALID_INPUT", "Add a song or film idea to get started.", 400);
  const reader = request.body.getReader();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new RequestError("REQUEST_TIMEOUT", "The brief took too long to upload. Try again.", 408)), timeoutMs);
      }),
      (async () => {
        const decoder = new TextDecoder("utf-8", { fatal: true });
        let bytes = 0;
        let text = "";
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          bytes += value.byteLength;
          if (bytes > MAX_REQUEST_BYTES) throw new RequestError("REQUEST_TOO_LARGE", "The brief is too large. Shorten it and try again.", 413);
          text += decoder.decode(value, { stream: true });
        }
        text += decoder.decode();
        return JSON.parse(text);
      })(),
    ]);
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError("INVALID_JSON", "We could not read this brief. Check the input and try again.", 400);
  } finally {
    clearTimeout(timer);
    void reader.cancel().catch(() => {});
  }
}

export async function fingerprint(request: Request, input: unknown): Promise<string> {
  // Only short-lived hashes live in the gate. No creative text or identity is logged.
  const caller = request.headers.get("oai-authenticated-user-id") ?? request.headers.get("cf-connecting-ip") ?? "shared";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${caller}\n${JSON.stringify(input)}`));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function handleGenerate(request: Request, environment: Environment, dependencies: Dependencies = {}): Promise<Response> {
  const requestId = (dependencies.requestId ?? (() => crypto.randomUUID()))();
  let release: (() => void) | undefined;
  try {
    checkRequest(request);
    const input = parseBriefInput(await readRequestJson(request, dependencies.bodyTimeoutMs ?? BODY_TIMEOUT_MS));
    const configuration = getConfiguration(environment);
    if (!configuration.configured) {
      throw new RequestError("NOT_CONFIGURED", "Generation is not connected yet. The site owner needs to configure an AI API key.", 503);
    }
    release = (dependencies.gate ?? defaultGate).acquire(await fingerprint(request, input));
    const raw = await generateWithProvider(input, {
      apiKey: configuration.apiKey,
      model: configuration.model,
      transport: dependencies.transport,
      timeoutMs: dependencies.timeoutMs,
      signal: request.signal,
    });
    let draft;
    try {
      draft = assembleDraft(parseGeneratedFields(raw, input), input);
    } catch (error) {
      if (!(error instanceof MetadataValidationError)) throw error;
      throw new ProviderError("INVALID_AI_OUTPUT", "The AI returned a draft that did not pass our checks. Your existing work is safe; try generating again.");
    }
    return jsonResponse({
      draft,
      meta: {
        requestId,
        model: configuration.model,
        generatedAt: new Date((dependencies.now ?? Date.now)()).toISOString(),
      },
    });
  } catch (error) {
    if (error instanceof MetadataValidationError) {
      return jsonResponse({ error: { code: "INVALID_INPUT", message: error.message }, requestId }, 400);
    }
    if (error instanceof RequestError || error instanceof ProviderError) {
      return jsonResponse({ error: { code: error.code, message: error.message }, requestId }, error.status);
    }
    // Deliberately omit exception details: transports can include credentials or prompts.
    return jsonResponse({ error: { code: "INTERNAL_ERROR", message: "Something went wrong. Your existing work is safe; try again." }, requestId }, 500);
  } finally {
    release?.();
  }
}

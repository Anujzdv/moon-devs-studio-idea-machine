import { env } from "cloudflare:workers";
import { handleStatus } from "../../../lib/generation.ts";

export async function GET(): Promise<Response> {
  return handleStatus(env as { GEMINI_API_KEY?: string; GEMINI_MODEL?: string });
}

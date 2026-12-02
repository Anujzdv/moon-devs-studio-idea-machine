import { env } from "cloudflare:workers";
import { handleGenerate } from "../../../lib/generation.ts";

export async function POST(request: Request): Promise<Response> {
  return handleGenerate(request, env as { GEMINI_API_KEY?: string; GEMINI_MODEL?: string });
}

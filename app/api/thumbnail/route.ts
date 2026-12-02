import { env } from 'cloudflare:workers';
import { handleThumbnail } from '../../../lib/thumbnail.ts';
export async function POST(request: Request): Promise<Response> {
  return handleThumbnail(request,env as { GEMINI_API_KEY?: string; GEMINI_MODEL?: string; GEMINI_IMAGE_MODEL?: string });
}

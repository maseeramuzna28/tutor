// POST /api/lessons/image — On-demand educational visual generation via Cloudflare Workers AI
// Model: @cf/black-forest-labs/flux-1-schnell
// Keeps all text, equations, labels, and formulas on the frontend (no AI-rendered text in images).

import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { requireRole } from '@/lib/auth';

export const maxDuration = 60;

type VisualStyle = 'cartoon' | 'flashcard' | 'comic';

const STYLE_PREFIX: Record<VisualStyle, string> = {
  cartoon:
    'Clean colorful educational cartoon illustration, modern flat vector art style, bright university textbook aesthetic, expressive visual metaphor',
  flashcard:
    'Minimalist high-contrast engineering flashcard visual, clean white background, bold geometric diagram metaphor, crisp studio lighting',
  comic:
    'Sequential comic-story panel illustration, vibrant educational graphic novel style, clear visual storytelling scene with expressive characters and props',
};

export async function POST(req: NextRequest) {
  const gate = await requireRole(req);
  if ('errorResponse' in gate) return gate.errorResponse;

  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const apiToken = process.env.CLOUDFLARE_API_TOKEN?.trim();
  if (!accountId || !apiToken || accountId.includes('your_') || apiToken.includes('your_')) {
    return apiError('Cloudflare Workers AI credentials are not configured on the server.', 500);
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return apiError('Invalid JSON request body.', 400);
  }

  const rawPrompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
  const topic = typeof body?.topic === 'string' ? body.topic.trim() : '';
  const stageTitle = typeof body?.stageTitle === 'string' ? body.stageTitle.trim() : '';
  const style: VisualStyle =
    body?.style === 'flashcard' || body?.style === 'comic' ? body.style : 'cartoon';

  if (!rawPrompt && !topic) {
    return apiError('An image prompt or topic is required.', 400);
  }

  const subjectDesc = [topic, stageTitle, rawPrompt].filter(Boolean).join(' — ');
  // Keep text, equations, labels, and formulas on the frontend, not inside the generated image
  const finalPrompt = `${STYLE_PREFIX[style]} illustrating the engineering concept: ${subjectDesc}. Pure visual scene only, strictly no text, no words, no letters, no numbers, no labels, no equations, and no formulas inside the image.`;

  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/@cf/black-forest-labs/flux-1-schnell`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45_000);

    const cfRes = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        prompt: finalPrompt.slice(0, 1000),
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!cfRes.ok) {
      const errText = await cfRes.text().catch(() => '');
      return apiError(`Cloudflare image generation failed (${cfRes.status}): ${errText.slice(0, 200)}`, 502);
    }

    const contentType = cfRes.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const json = await cfRes.json();
      const b64 = json?.result?.image;
      if (!b64 || typeof b64 !== 'string') {
        const msg = json?.errors?.[0]?.message || 'Cloudflare returned no image data.';
        return apiError(msg, 502);
      }
      return apiSuccess({
        imageUrl: `data:image/png;base64,${b64}`,
        style,
        model: '@cf/black-forest-labs/flux-1-schnell',
      });
    }

    // Binary image stream fallback
    const arrBuf = await cfRes.arrayBuffer();
    const mime = contentType.startsWith('image/') ? contentType.split(';')[0] : 'image/png';
    const b64 = Buffer.from(arrBuf).toString('base64');
    return apiSuccess({
      imageUrl: `data:${mime};base64,${b64}`,
      style,
      model: '@cf/black-forest-labs/flux-1-schnell',
    });
  } catch (err: any) {
    const msg = err?.name === 'AbortError' ? 'Cloudflare image request timed out.' : err?.message || 'Image generation failed.';
    return apiError(msg, 502);
  }
}

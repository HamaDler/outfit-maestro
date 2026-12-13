/**
 * OpenRouter's Images API (POST /api/v1/images), used for try-on. OpenRouter
 * sells prepaid credits and passes model prices through, so it reaches
 * Google's image models without a Google Cloud billing account.
 *
 * Plain fetch rather than an SDK: the AI SDK's OpenRouter provider covers
 * chat, not image output, and this is one small request.
 */

const ENDPOINT = 'https://openrouter.ai/api/v1/images';
/** Image generation usually takes 10-30 s; give up well after that. */
const TIMEOUT_MS = 120_000;

interface ImagesResponse {
  data?: { b64_json?: string; media_type?: string }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
  error?: { code?: number | string; message?: string };
}

export interface OpenRouterImageResult {
  image: Buffer;
  mediaType: string;
  /** The USD amount OpenRouter charged for this call (usage.cost). */
  costUsd: number | null;
  inputTokens?: number;
  outputTokens?: number;
}

export async function openRouterEditImage(options: {
  apiKey: string;
  model: string;
  prompt: string;
  /** In the order the prompt refers to them. */
  images: { data: Buffer; mediaType: string }[];
  aspectRatio: string;
  resolution: string;
}): Promise<OpenRouterImageResult> {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { Authorization: `Bearer ${options.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: options.model,
      prompt: options.prompt,
      // data: URLs, not links: nothing to host, and nothing that can expire
      // before OpenRouter fetches it.
      input_references: options.images.map((img) => ({
        type: 'image_url',
        image_url: { url: `data:${img.mediaType};base64,${img.data.toString('base64')}` },
      })),
      aspect_ratio: options.aspectRatio,
      resolution: options.resolution,
      n: 1,
      response_format: 'b64_json',
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  const body = (await res.json().catch(() => ({}))) as ImagesResponse;
  if (!res.ok) {
    // 402 = out of credits, 401 = bad key, 403 = key limit; failed generations aren't billed.
    throw new Error(`OpenRouter ${res.status}: ${body.error?.message ?? res.statusText}`);
  }
  const first = body.data?.[0];
  if (!first?.b64_json) throw new Error('OpenRouter returned no image');

  return {
    image: Buffer.from(first.b64_json, 'base64'),
    mediaType: first.media_type ?? 'image/png',
    costUsd: typeof body.usage?.cost === 'number' ? body.usage.cost : null,
    inputTokens: body.usage?.prompt_tokens,
    outputTokens: body.usage?.completion_tokens,
  };
}

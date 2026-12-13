import type { LanguageModelUsage } from 'ai';

/**
 * USD per 1M tokens (and per generated image), from the providers' pricing
 * pages on 2026-12-13. Recheck before launch: prices change, and Gemini 3.8
 * Flash doubles on 2027-01-01. A model missing here logs cost as null.
 *
 * DeepSeek charges half these prices off-peak (outside 01-04 and 06-10 UTC on
 * weekdays); the peak prices are used, so logged costs are an upper bound.
 * Input is the cache-miss price.
 */
const PRICES: Record<string, { input: number; output: number; perImage?: number }> = {
  'gemini-3.8-flash': { input: 0.75, output: 3.75 },
  'gemini-3.5-flash-lite': { input: 0.3, output: 2.5 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
  'claude-sonnet-5-5': { input: 2, output: 10 },
  'deepseek-flash': { input: 0.3, output: 1.2 },
  'deepseek-v4-pro': { input: 1.32, output: 3.96 },
  // Image models: priced per output image (1K size) plus input tokens. The
  // image itself also shows up as output tokens; those are covered by perImage.
  'gemini-nano-banana-3': { input: 1.5, output: 7.5, perImage: 0.0336 },
  'gemini-3.1-flash-image': { input: 0.5, output: 3, perImage: 0.067 },
};

export function costUsd(modelId: string, usage: LanguageModelUsage, images = 0): number | null {
  const price = PRICES[modelId];
  if (!price) return null;
  const input = ((usage.inputTokens ?? 0) / 1_000_000) * price.input;
  const output =
    price.perImage !== undefined
      ? images * price.perImage
      : ((usage.outputTokens ?? 0) / 1_000_000) * price.output;
  // Rounded to 6 decimals (a millionth of a dollar), which is what Decimal stores.
  return Math.round((input + output) * 1e6) / 1e6;
}

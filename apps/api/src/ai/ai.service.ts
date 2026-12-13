import { createAnthropic } from '@ai-sdk/anthropic';
import { createDeepSeek } from '@ai-sdk/deepseek';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type ItemTags, itemTagsSchema } from '@wardrobe/shared';
import { createProviderRegistry, generateText, type LanguageModelUsage, Output } from 'ai';
import type { Env } from '../config/env';
import { openRouterEditImage } from './openrouter-images';
import { costUsd } from './pricing';
import { OUTFIT_SYSTEM, STYLE_PROFILE_SYSTEM, TAGGING_SYSTEM, tryOnPrompt } from './prompts';
import { type OutfitResult, outfitResultSchema, styleSummarySchema } from './schemas';

/** The jobs the app gives to a model. Each maps to an AI_*_MODEL env var. */
export type AiJob = 'tagging' | 'outfit' | 'outfitStrong' | 'profile' | 'tryOn';
type Provider = 'google' | 'anthropic' | 'deepseek' | 'openrouter';
/** Providers reached through the AI SDK registry. OpenRouter is called directly (try-on only). */
type SdkProvider = Exclude<Provider, 'openrouter'>;

const MODEL_ENV = {
  tagging: 'AI_TAGGING_MODEL',
  outfit: 'AI_OUTFIT_MODEL',
  outfitStrong: 'AI_OUTFIT_STRONG_MODEL',
  profile: 'AI_PROFILE_MODEL',
  tryOn: 'AI_TRYON_MODEL',
} as const satisfies Record<AiJob, keyof Env>;

const KEY_ENV = {
  google: 'GOOGLE_GENERATIVE_AI_API_KEY',
  anthropic: 'ANTHROPIC_API_KEY',
  deepseek: 'DEEPSEEK_API_KEY',
  openrouter: 'OPENROUTER_API_KEY',
} as const satisfies Record<Provider, keyof Env>;

/** Thrown when a job's provider has no API key. Nest turns it into a 503. */
export class AiNotConfiguredException extends ServiceUnavailableException {
  constructor(job: AiJob, keyEnv: string) {
    super(`AI is not configured for ${job}: set ${keyEnv} in apps/api/.env`);
  }
}

export interface AiCallInfo {
  modelId: string;
  costUsd: number | null;
}

/**
 * Keeps routine jobs cheap: little "thinking" before answering. Each provider
 * reads only its own key, so both can be passed whichever model is configured.
 * structuredOutputMode "outputFormat" uses Claude's native JSON-schema output.
 */
const CHEAP_REASONING = {
  google: { thinkingConfig: { thinkingLevel: 'low' } },
  anthropic: { effort: 'low', structuredOutputMode: 'outputFormat' },
  // DeepSeek thinks by default; picking from a short list doesn't need it, and it's faster off.
  deepseek: { thinking: { type: 'disabled' } },
} as const;

/**
 * The one place the app talks to AI models (the spec's AiModule). Everything
 * goes through the Vercel AI SDK (except OpenRouter images), so the same code
 * works with DeepSeek, Gemini or Claude; which model does which job is config
 * (AI_*_MODEL in .env).
 *
 * API keys stay here on the server; the phone never sees them.
 */
@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private readonly registry: ReturnType<typeof buildRegistry>;
  private readonly specs: Record<AiJob, string>;
  private readonly keys: Record<Provider, string | undefined>;

  constructor(config: ConfigService<Env, true>) {
    this.keys = {
      google: config.get(KEY_ENV.google, { infer: true }),
      anthropic: config.get(KEY_ENV.anthropic, { infer: true }),
      deepseek: config.get(KEY_ENV.deepseek, { infer: true }),
      openrouter: config.get(KEY_ENV.openrouter, { infer: true }),
    };
    this.specs = {
      tagging: config.get(MODEL_ENV.tagging, { infer: true }),
      outfit: config.get(MODEL_ENV.outfit, { infer: true }),
      outfitStrong: config.get(MODEL_ENV.outfitStrong, { infer: true }),
      profile: config.get(MODEL_ENV.profile, { infer: true }),
      tryOn: config.get(MODEL_ENV.tryOn, { infer: true }),
    };
    this.registry = buildRegistry(this.keys);
  }

  isConfigured(job: AiJob): boolean {
    return Boolean(this.keys[this.provider(job)]);
  }

  /** Throws the 503 that names the missing key, for checks before queueing work. */
  assertConfigured(job: AiJob): void {
    if (!this.isConfigured(job)) throw new AiNotConfiguredException(job, KEY_ENV[this.provider(job)]);
  }

  /** Tags one clothing photo (a JPEG of the background-removed cutout). */
  async tagItem(image: Buffer): Promise<{ tags: ItemTags } & AiCallInfo> {
    const { model, modelId } = this.resolve('tagging');
    const result = await generateText({
      model,
      system: TAGGING_SYSTEM,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'file', data: image, mediaType: 'image/jpeg' },
            { type: 'text', text: 'Tag this item.' },
          ],
        },
      ],
      output: Output.object({ schema: itemTagsSchema, name: 'item_tags' }),
      providerOptions: CHEAP_REASONING,
    });
    return { tags: result.output, ...this.track('tagging', modelId, result.totalUsage) };
  }

  /** Condenses the user's free-text style profile once, when they save it. */
  async condenseStyleProfile(profileText: string): Promise<{ summary: string } & AiCallInfo> {
    const { model, modelId } = this.resolve('profile');
    const result = await generateText({
      model,
      system: STYLE_PROFILE_SYSTEM,
      prompt: profileText,
      output: Output.object({ schema: styleSummarySchema, name: 'style_summary' }),
      providerOptions: CHEAP_REASONING,
    });
    return { summary: result.output.summary.trim(), ...this.track('profile', modelId, result.totalUsage) };
  }

  /**
   * Picks outfits from a pre-filtered candidate list. `context` is the stable
   * profile summary first, then this request's details; see OutfitsService.
   */
  async pickOutfits(context: string, better: boolean): Promise<{ result: OutfitResult } & AiCallInfo> {
    const job: AiJob = better ? 'outfitStrong' : 'outfit';
    const { model, modelId } = this.resolve(job);
    const result = await generateText({
      model,
      system: OUTFIT_SYSTEM,
      prompt: context,
      output: Output.object({ schema: outfitResultSchema, name: 'outfits' }),
      // "Try again, better" also thinks harder; the default stays cheap.
      providerOptions: better
        ? { anthropic: { structuredOutputMode: 'outputFormat' }, deepseek: { reasoningEffort: 'high' } }
        : CHEAP_REASONING,
    });
    return { result: result.output, ...this.track(job, modelId, result.totalUsage) };
  }

  /** Renders the person in the body photo wearing the given items. */
  async tryOn(
    bodyPhoto: Buffer,
    items: { image: Buffer; description: string }[],
  ): Promise<{ image: Uint8Array; mediaType: string } & AiCallInfo> {
    const prompt = tryOnPrompt(items.map((i) => i.description));
    if (this.provider('tryOn') === 'openrouter') {
      this.assertConfigured('tryOn');
      const modelId = this.specs.tryOn.slice('openrouter:'.length);
      const result = await openRouterEditImage({
        apiKey: this.keys.openrouter!,
        model: modelId,
        prompt,
        // Same order as the prompt: the person first, then the items.
        images: [bodyPhoto, ...items.map((i) => i.image)].map((data) => ({ data, mediaType: 'image/jpeg' })),
        aspectRatio: '3:4',
        resolution: '1K',
      });
      // OpenRouter reports what it charged, so no price table is needed.
      const cost = result.costUsd === null ? 'unknown' : `$${result.costUsd.toFixed(6)}`;
      this.logger.log(
        `tryOn ${modelId} via OpenRouter: ${result.inputTokens ?? '?'} in / ${result.outputTokens ?? '?'} out tokens, cost ${cost}`,
      );
      return { image: result.image, mediaType: result.mediaType, modelId, costUsd: result.costUsd };
    }

    const { model, modelId } = this.resolve('tryOn');
    const result = await generateText({
      model,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'file', data: bodyPhoto, mediaType: 'image/jpeg' },
            ...items.map((i) => ({ type: 'file' as const, data: i.image, mediaType: 'image/jpeg' })),
          ],
        },
      ],
      providerOptions: {
        // Ask Gemini's image models for an image back, portrait, at 1K (the
        // cheapest size; a phone screen doesn't need more).
        google: { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio: '3:4', imageSize: '1K' } },
      },
    });
    const file = result.files.find((f) => f.mediaType.startsWith('image/'));
    if (!file) throw new Error(`Try-on model returned no image: ${result.text.slice(0, 200)}`);
    return {
      image: file.uint8Array,
      mediaType: file.mediaType,
      ...this.track('tryOn', modelId, result.totalUsage, 1),
    };
  }

  private provider(job: AiJob): Provider {
    return this.specs[job].split(':')[0] as Provider;
  }

  private resolve(job: AiJob) {
    const provider = this.provider(job);
    if (!this.keys[provider]) throw new AiNotConfiguredException(job, KEY_ENV[provider]);
    const spec = this.specs[job] as `${SdkProvider}:${string}`;
    return { model: this.registry.languageModel(spec), modelId: spec.slice(provider.length + 1) };
  }

  /** Logs every call's tokens and cost, so you see the real number per request. */
  private track(job: AiJob, modelId: string, usage: LanguageModelUsage, images = 0): AiCallInfo {
    const cost = costUsd(modelId, usage, images);
    this.logger.log(
      `${job} ${modelId}: ${usage.inputTokens ?? '?'} in / ${usage.outputTokens ?? '?'} out tokens` +
        (images ? `, ${images} image(s)` : '') +
        `, cost ${cost === null ? 'unknown (add the model to pricing.ts)' : `$${cost.toFixed(6)}`}`,
    );
    return { modelId, costUsd: cost };
  }
}

/** A registry resolves "provider:model" strings (from .env) to model objects. */
function buildRegistry(keys: Record<Provider, string | undefined>) {
  return createProviderRegistry({
    google: createGoogleGenerativeAI({ apiKey: keys.google }),
    anthropic: createAnthropic({ apiKey: keys.anthropic }),
    deepseek: createDeepSeek({ apiKey: keys.deepseek }),
  });
}

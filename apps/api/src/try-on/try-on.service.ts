import { InjectQueue } from '@nestjs/bullmq';
import { HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { TryOn } from '@wardrobe/shared';
import type { Queue } from 'bullmq';
import { AiService } from '../ai/ai.service';
import type { Env } from '../config/env';
import { Prisma } from '../generated/prisma/client';
import { OutfitsService } from '../outfits/outfits.service';
import { PrismaService } from '../prisma/prisma.service';
import { TRY_ON_QUEUE, type TryOnJob } from '../queue/queue.module';
import { StorageService } from '../storage/storage.service';
import { BodyPhotosService } from './body-photos.service';
import { toTryOn } from './try-on.view';

@Injectable()
export class TryOnService {
  private readonly dailyLimit: number;

  constructor(
    config: ConfigService<Env, true>,
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
    private readonly outfits: OutfitsService,
    private readonly bodyPhotos: BodyPhotosService,
    private readonly storage: StorageService,
    @InjectQueue(TRY_ON_QUEUE) private readonly queue: Queue<TryOnJob>,
  ) {
    this.dailyLimit = config.get('TRYON_DAILY_LIMIT', { infer: true });
  }

  /**
   * POST /outfits/:id/try-on. Image generation is the priciest call in the
   * app, so three guards come first:
   * 1. cache: one try-on per (outfit, photo); asking again returns it for free;
   * 2. a daily limit per user (TRYON_DAILY_LIMIT, counted in UTC days);
   * 3. no key configured: a clear 503 now, instead of a job that can only fail.
   */
  async create(userId: string, outfitId: string, bodyPhotoId?: string): Promise<TryOn> {
    await this.outfits.findOwned(userId, outfitId);
    const photo = await this.bodyPhotos.resolve(userId, bodyPhotoId);

    const pair = { outfitId_bodyPhotoId: { outfitId, bodyPhotoId: photo.id } };
    const existing = await this.prisma.tryOn.findUnique({ where: pair });
    if (existing && existing.status !== 'FAILED') return toTryOn(existing, this.storage);

    this.ai.assertConfigured('tryOn');
    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);
    const today = await this.prisma.tryOn.count({ where: { outfit: { userId }, createdAt: { gte: startOfDay } } });
    if (today >= this.dailyLimit) {
      throw new HttpException(`Daily try-on limit reached (${this.dailyLimit}). Try again tomorrow.`, HttpStatus.TOO_MANY_REQUESTS);
    }

    // A failed one is replaced, so its retry counts toward today's limit.
    if (existing) await this.prisma.tryOn.delete({ where: { id: existing.id } });
    let tryOn;
    try {
      tryOn = await this.prisma.tryOn.create({ data: { outfitId, bodyPhotoId: photo.id } });
    } catch (error) {
      // P2002 = unique constraint: a double tap created it a moment ago. Return that one.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return toTryOn(await this.prisma.tryOn.findUniqueOrThrow({ where: pair }), this.storage);
      }
      throw error;
    }

    await this.queue.add(
      'try-on',
      { tryOnId: tryOn.id },
      {
        jobId: `try-on-${tryOn.id}`,
        // One retry only: each attempt is a paid image generation.
        attempts: 2,
        backoff: { type: 'exponential', delay: 10_000 },
        removeOnComplete: true,
        removeOnFail: true,
      },
    );
    return toTryOn(tryOn, this.storage);
  }

  /** GET /try-ons/:id: the app polls this until DONE or FAILED. */
  async findOne(userId: string, id: string): Promise<TryOn> {
    const tryOn = await this.prisma.tryOn.findFirst({ where: { id, outfit: { userId } } });
    if (!tryOn) throw new NotFoundException('Try-on not found');
    return toTryOn(tryOn, this.storage);
  }
}

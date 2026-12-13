import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Slot } from '@wardrobe/shared';
import { type Job, UnrecoverableError } from 'bullmq';
import { AiService } from '../ai/ai.service';
import { toModelJpeg } from '../images/images';
import { PrismaService } from '../prisma/prisma.service';
import { TRY_ON_QUEUE, type TryOnJob } from '../queue/queue.module';
import { StorageService } from '../storage/storage.service';

/** Spec: render the core 3-5 items. More items make the image model less accurate. */
const MAX_ITEMS = 5;
const SLOT_PRIORITY: Slot[] = ['ONE_PIECE', 'TOP', 'BOTTOM', 'OUTER', 'SHOES', 'ACCESSORY'];
const EXTENSIONS: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

/**
 * The worker for the "try-on" queue: sends the body photo and the item
 * cutouts to the image model and stores the result.
 *
 * concurrency 2: the work is waiting on the AI API, not the CPU.
 */
@Processor(TRY_ON_QUEUE, { concurrency: 2 })
export class TryOnProcessor extends WorkerHost {
  private readonly logger = new Logger(TryOnProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly ai: AiService,
  ) {
    super();
  }

  async process(job: Job<TryOnJob>): Promise<void> {
    const tryOn = await this.prisma.tryOn.findUnique({
      where: { id: job.data.tryOnId },
      include: { bodyPhoto: true, outfit: { include: { items: { include: { item: true } } } } },
    });
    if (!tryOn) return; // deleted while queued
    // UnrecoverableError tells BullMQ not to retry: no key won't fix itself.
    if (!this.ai.isConfigured('tryOn')) throw new UnrecoverableError('Try-on model is not configured');

    await this.prisma.tryOn.update({ where: { id: tryOn.id }, data: { status: 'RUNNING' } });

    const core = [...tryOn.outfit.items]
      .sort((a, b) => SLOT_PRIORITY.indexOf(a.slot) - SLOT_PRIORITY.indexOf(b.slot))
      .slice(0, MAX_ITEMS);
    const items = await Promise.all(
      core.map(async ({ item }) => ({
        image: await toModelJpeg(await this.storage.getObject(item.cutoutKey ?? item.originalKey)),
        description: [item.colors.join(' and '), item.subcategory ?? item.category?.toLowerCase()].filter(Boolean).join(' '),
      })),
    );
    // The person needs more detail than a clothing item: 1024 px.
    const body = await toModelJpeg(await this.storage.getObject(tryOn.bodyPhoto.key), 1024);

    const result = await this.ai.tryOn(body, items);
    const resultKey = `users/${tryOn.outfit.userId}/try-ons/${tryOn.id}.${EXTENSIONS[result.mediaType] ?? 'png'}`;
    await this.storage.putObject(resultKey, Buffer.from(result.image), result.mediaType);
    await this.prisma.tryOn.update({
      where: { id: tryOn.id },
      data: { status: 'DONE', resultKey, costUsd: result.costUsd },
    });
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<TryOnJob> | undefined, error: Error): Promise<void> {
    if (!job) return;
    const final = error instanceof UnrecoverableError || job.attemptsMade >= (job.opts.attempts ?? 1);
    this.logger.error(`try-on ${job.data.tryOnId} attempt ${job.attemptsMade} failed: ${error.message}`);
    if (final) {
      await this.prisma.tryOn.updateMany({ where: { id: job.data.tryOnId }, data: { status: 'FAILED' } });
    }
  }
}

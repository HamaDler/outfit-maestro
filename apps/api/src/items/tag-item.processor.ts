import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { type Job, UnrecoverableError } from 'bullmq';
import { AiService } from '../ai/ai.service';
import { BackgroundRemovalService } from '../images/background-removal.service';
import { toModelJpeg } from '../images/images';
import { PrismaService } from '../prisma/prisma.service';
import { TAG_ITEM_QUEUE, type TagItemJob } from '../queue/queue.module';
import { StorageService } from '../storage/storage.service';

/**
 * The worker for the "tag-item" queue: background removal, then AI tagging.
 *
 * Jobs can run more than once (a retry after a crash, or "retag"), so every
 * step is idempotent, meaning running it twice gives the same result as once:
 * - the cutout always goes to the same storage key, overwriting the old one;
 * - tags are written with a plain update, not appended;
 * - an item deleted while its job waited is simply skipped.
 *
 * concurrency 1: background removal uses all CPU cores for ~5 s, so running
 * two at once would only make both slower.
 */
@Processor(TAG_ITEM_QUEUE, { concurrency: 1 })
export class TagItemProcessor extends WorkerHost {
  private readonly logger = new Logger(TagItemProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly backgroundRemoval: BackgroundRemovalService,
    private readonly ai: AiService,
  ) {
    super();
  }

  async process(job: Job<TagItemJob>): Promise<void> {
    try {
      await this.run(job);
    } catch (error) {
      // sharp (and the ONNX pipeline, which uses it) can't decode the file.
      // Retrying can't fix a broken file, so fail now instead of 3 times.
      if (error instanceof Error && /unsupported image format|corrupt|premature end/i.test(error.message)) {
        throw new UnrecoverableError(`Photo can't be read as an image: ${error.message}`);
      }
      throw error;
    }
  }

  private async run(job: Job<TagItemJob>): Promise<void> {
    const item = await this.prisma.item.findUnique({ where: { id: job.data.itemId } });
    if (!item) return; // deleted while queued: nothing to do

    // Step 1: background removal (skipped if already done on an earlier try).
    let cutoutKey = item.cutoutKey;
    if (!cutoutKey) {
      if (this.backgroundRemoval.isAvailable()) {
        const original = await this.storage.getObject(item.originalKey);
        const cutout = await this.backgroundRemoval.removeBackground(original);
        cutoutKey = `users/${item.userId}/items/${item.id}-cutout.png`;
        await this.storage.putObject(cutoutKey, cutout, 'image/png');
        await this.prisma.item.update({ where: { id: item.id }, data: { cutoutKey } });
      } else {
        this.logger.warn('Background removal model not downloaded; using the original photo. Run model:download.');
      }
    }

    // Step 2: tagging. Without an AI key the item is still usable: it becomes
    // READY untagged, and the user can tag it by hand (or retag later).
    if (this.ai.isConfigured('tagging')) {
      const image = await toModelJpeg(await this.storage.getObject(cutoutKey ?? item.originalKey));
      const { tags } = await this.ai.tagItem(image);
      const columns = {
        category: tags.category,
        subcategory: tags.subcategory.trim().toLowerCase(),
        colors: tags.colors.map((c) => c.trim().toLowerCase()),
        pattern: tags.pattern.trim().toLowerCase(),
        material: tags.material.trim().toLowerCase(),
        style: tags.style.map((s) => s.trim().toLowerCase()),
        formality: tags.formality,
        seasons: tags.seasons,
        warmth: tags.warmth,
      };
      await this.prisma.item.update({
        where: { id: item.id },
        // The user's corrections win over the model: keep the raw output for
        // debugging, but don't overwrite tags they edited.
        data: item.userEdited ? { aiTags: tags } : { ...columns, aiTags: tags },
      });
    } else {
      this.logger.warn(`Tagging skipped for item ${item.id}: no AI key configured`);
    }

    await this.prisma.item.update({ where: { id: item.id }, data: { status: 'READY' } });
  }

  /**
   * Runs after every failed attempt. Only once BullMQ has used up all the
   * attempts does the item become FAILED (the app then offers "retry").
   */
  @OnWorkerEvent('failed')
  async onFailed(job: Job<TagItemJob> | undefined, error: Error): Promise<void> {
    if (!job) return;
    // UnrecoverableError skips the remaining attempts, so it is final too.
    const final = error instanceof UnrecoverableError || error.name === 'UnrecoverableError' || job.attemptsMade >= (job.opts.attempts ?? 1);
    this.logger.error(`tag-item ${job.data.itemId} attempt ${job.attemptsMade} failed: ${error.message}`);
    if (final) {
      await this.prisma.item.updateMany({ where: { id: job.data.itemId }, data: { status: 'FAILED' } });
    }
  }
}

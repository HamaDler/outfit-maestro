import { randomUUID } from 'node:crypto';
import { InjectQueue } from '@nestjs/bullmq';
import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  type Item,
  type ListItemsQuery,
  MAX_UPLOAD_BYTES,
  type UpdateItemInput,
  type UploadContentType,
  type UploadUrlResponse,
} from '@wardrobe/shared';
import type { ItemModel } from '../generated/prisma/models';
import type { Queue } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service';
import { TAG_ITEM_QUEUE, type TagItemJob } from '../queue/queue.module';
import { sniffImageType } from '../images/images';
import { StorageService } from '../storage/storage.service';

const EXTENSIONS: Record<UploadContentType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};
const UPLOAD_URL_TTL_SECONDS = 5 * 60;

/** Every user's photos live under their own prefix, which create() checks. */
const itemKeyPrefix = (userId: string) => `users/${userId}/items/`;

@Injectable()
export class ItemsService {
  private readonly logger = new Logger(ItemsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    @InjectQueue(TAG_ITEM_QUEUE) private readonly tagQueue: Queue<TagItemJob>,
  ) {}

  async findAll(userId: string, filters: ListItemsQuery = {}): Promise<Item[]> {
    const items = await this.prisma.item.findMany({
      where: {
        userId,
        category: filters.category,
        // `has` = "the array column contains this value" (Postgres @> under the hood).
        colors: filters.color ? { has: filters.color } : undefined,
        seasons: filters.season ? { has: filters.season } : undefined,
      },
      orderBy: { createdAt: 'desc' },
    });
    // Signing is local crypto (no network call), so signing 100 URLs is cheap.
    return Promise.all(items.map((item) => this.toItem(item)));
  }

  async findOne(userId: string, id: string): Promise<Item> {
    return this.toItem(await this.findOwned(userId, id));
  }

  /** The user corrects tags. Their values win over the model from now on. */
  async update(userId: string, id: string, input: UpdateItemInput): Promise<Item> {
    await this.findOwned(userId, id);
    const item = await this.prisma.item.update({
      where: { id },
      data: { ...input, userEdited: true },
    });
    return this.toItem(item);
  }

  /** Deletes the item, its photos, and every reference to it. */
  async remove(userId: string, id: string): Promise<void> {
    const item = await this.findOwned(userId, id);

    // A transaction: both writes happen, or neither does. Deleting the row
    // also removes it from outfits (onDelete: Cascade on OutfitItem).
    // neverItemIds is a plain array, not a foreign key, so it's cleaned here.
    const profile = await this.prisma.styleProfile.findUnique({ where: { userId } });
    await this.prisma.$transaction([
      this.prisma.item.delete({ where: { id } }),
      ...(profile?.neverItemIds.includes(id)
        ? [
            this.prisma.styleProfile.update({
              where: { userId },
              data: { neverItemIds: profile.neverItemIds.filter((itemId) => itemId !== id) },
            }),
          ]
        : []),
    ]);

    // Photos last: if storage is briefly down, the item is still gone for the
    // user and only an orphaned file is left behind (logged), not a broken item.
    for (const key of [item.originalKey, item.cutoutKey]) {
      if (!key) continue;
      await this.storage.delete(key).catch((error: unknown) => {
        this.logger.warn(`Could not delete ${key}: ${String(error)}`);
      });
    }
  }

  async createUploadUrl(userId: string, contentType: UploadContentType): Promise<UploadUrlResponse> {
    // The server picks the key, not the client: a random name under the
    // user's own prefix, so nobody can overwrite someone else's photo.
    const key = `${itemKeyPrefix(userId)}${randomUUID()}.${EXTENSIONS[contentType]}`;
    const uploadUrl = await this.storage.createUploadUrl(key, contentType, UPLOAD_URL_TTL_SECONDS);
    return {
      key,
      uploadUrl,
      expiresAt: new Date(Date.now() + UPLOAD_URL_TTL_SECONDS * 1000).toISOString(),
    };
  }

  async create(userId: string, key: string): Promise<Item> {
    // The key comes back from the client, so check it again: it must be one of
    // this user's keys, and the upload must have actually happened.
    if (!key.startsWith(itemKeyPrefix(userId))) {
      throw new ForbiddenException('That storage key does not belong to you');
    }
    const stored = await this.storage.stat(key);
    if (!stored) {
      throw new BadRequestException('No uploaded photo found for that key');
    }
    if (stored.size > MAX_UPLOAD_BYTES) {
      await this.storage.delete(key);
      throw new BadRequestException(`Photo is larger than ${MAX_UPLOAD_BYTES / 1024 / 1024} MB`);
    }
    if (!sniffImageType(await this.storage.readHead(key))) {
      await this.storage.delete(key);
      throw new BadRequestException('The upload is not a JPEG, PNG or WebP image');
    }

    // Status starts as PROCESSING (schema default). The tag-item job removes
    // the background, tags the item, and sets READY (or FAILED).
    const item = await this.prisma.item.create({ data: { userId, originalKey: key } });
    await this.enqueueTagging(item.id);
    return this.toItem(item);
  }

  /** Runs background removal (if not done yet) and AI tagging again. */
  async retag(userId: string, id: string): Promise<Item> {
    const item = await this.findOwned(userId, id);
    const updated = await this.prisma.item.update({ where: { id: item.id }, data: { status: 'PROCESSING' } });
    await this.enqueueTagging(item.id);
    return this.toItem(updated);
  }

  /**
   * Adds a tag-item job. jobId makes it deduplicated: while a job for this
   * item is still waiting or running, adding another one does nothing.
   * Finished jobs are removed (the result lives in the database), which frees
   * the id for a later retag.
   */
  private async enqueueTagging(itemId: string): Promise<void> {
    await this.tagQueue.add(
      'tag',
      { itemId },
      {
        jobId: `tag-${itemId}`,
        attempts: 3,
        // Waits 5 s, then 10 s, before retrying: gives a flaky API time to recover.
        backoff: { type: 'exponential', delay: 5000 },
        removeOnComplete: true,
        removeOnFail: true,
      },
    );
  }

  /** The item, if it exists and belongs to this user. Someone else's id is a 404, not a 403: don't reveal it exists. */
  private async findOwned(userId: string, id: string): Promise<ItemModel> {
    const item = await this.prisma.item.findFirst({ where: { id, userId } });
    if (!item) throw new NotFoundException('Item not found');
    return item;
  }

  /**
   * Database row -> API response. This is where internal columns (storage
   * keys, raw AI output) are dropped and the photo becomes a signed URL.
   */
  async toItem(item: ItemModel): Promise<Item> {
    return {
      id: item.id,
      status: item.status,
      // The background-removed cutout once tagging made one, else the original.
      imageUrl: await this.storage.createDownloadUrl(item.cutoutKey ?? item.originalKey),
      category: item.category,
      subcategory: item.subcategory,
      colors: item.colors,
      pattern: item.pattern,
      material: item.material,
      style: item.style,
      formality: item.formality,
      seasons: item.seasons,
      warmth: item.warmth,
      userEdited: item.userEdited,
      lastWornAt: item.lastWornAt?.toISOString() ?? null,
      createdAt: item.createdAt.toISOString(),
    };
  }
}

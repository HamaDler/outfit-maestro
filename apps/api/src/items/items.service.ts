import { randomUUID } from 'node:crypto';
import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { type Item, MAX_UPLOAD_BYTES, type UploadContentType, type UploadUrlResponse } from '@wardrobe/shared';
import type { ItemModel } from '../generated/prisma/models';
import { PrismaService } from '../prisma/prisma.service';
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
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async findAll(userId: string): Promise<Item[]> {
    const items = await this.prisma.item.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
    // Signing is local crypto (no network call), so signing 100 URLs is cheap.
    return Promise.all(items.map((item) => this.toItem(item)));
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

    // Status starts as PROCESSING (schema default). In Phase 2, this is where
    // the tag-item job gets queued; it sets READY or FAILED when done.
    const item = await this.prisma.item.create({ data: { userId, originalKey: key } });
    return this.toItem(item);
  }

  /**
   * Database row -> API response. This is where internal columns (storage
   * keys, raw AI output) are dropped and the photo becomes a signed URL.
   */
  private async toItem(item: ItemModel): Promise<Item> {
    return {
      id: item.id,
      status: item.status,
      // The background-removed cutout once Phase 2 makes one, else the original.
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

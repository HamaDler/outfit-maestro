import { randomUUID } from 'node:crypto';
import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  type BodyPhoto,
  type CreateBodyPhotoRequest,
  MAX_UPLOAD_BYTES,
  type UploadContentType,
  type UploadUrlResponse,
} from '@wardrobe/shared';
import type { BodyPhotoModel } from '../generated/prisma/models';
import { PrismaService } from '../prisma/prisma.service';
import { sniffImageType } from '../images/images';
import { StorageService } from '../storage/storage.service';

const EXTENSIONS: Record<UploadContentType, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const UPLOAD_URL_TTL_SECONDS = 5 * 60;
/** Body photos are more sensitive than clothes: their links expire sooner. */
const VIEW_URL_TTL_SECONDS = 10 * 60;
const bodyKeyPrefix = (userId: string) => `users/${userId}/body/`;

/**
 * Full-body photos for try-on. Same upload flow as items (presigned PUT, then
 * register the key), without the processing step.
 */
@Injectable()
export class BodyPhotosService {
  private readonly logger = new Logger(BodyPhotosService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async createUploadUrl(userId: string, contentType: UploadContentType): Promise<UploadUrlResponse> {
    const key = `${bodyKeyPrefix(userId)}${randomUUID()}.${EXTENSIONS[contentType]}`;
    const uploadUrl = await this.storage.createUploadUrl(key, contentType, UPLOAD_URL_TTL_SECONDS);
    return { key, uploadUrl, expiresAt: new Date(Date.now() + UPLOAD_URL_TTL_SECONDS * 1000).toISOString() };
  }

  async create(userId: string, input: CreateBodyPhotoRequest): Promise<BodyPhoto> {
    if (!input.key.startsWith(bodyKeyPrefix(userId))) throw new ForbiddenException('That storage key does not belong to you');
    const stored = await this.storage.stat(input.key);
    if (!stored) throw new BadRequestException('No uploaded photo found for that key');
    if (stored.size > MAX_UPLOAD_BYTES) {
      await this.storage.delete(input.key);
      throw new BadRequestException(`Photo is larger than ${MAX_UPLOAD_BYTES / 1024 / 1024} MB`);
    }
    if (!sniffImageType(await this.storage.readHead(input.key))) {
      await this.storage.delete(input.key);
      throw new BadRequestException('The upload is not a JPEG, PNG or WebP image');
    }

    // The first photo is always the default; there must be exactly one.
    const count = await this.prisma.bodyPhoto.count({ where: { userId } });
    const isDefault = input.isDefault || count === 0;
    const create = this.prisma.bodyPhoto.create({ data: { userId, key: input.key, isDefault } });
    if (!isDefault) return this.toBodyPhoto(await create);
    const [, photo] = await this.prisma.$transaction([
      this.prisma.bodyPhoto.updateMany({ where: { userId, isDefault: true }, data: { isDefault: false } }),
      create,
    ]);
    return this.toBodyPhoto(photo);
  }

  async findAll(userId: string): Promise<BodyPhoto[]> {
    const photos = await this.prisma.bodyPhoto.findMany({
      where: { userId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });
    return Promise.all(photos.map((p) => this.toBodyPhoto(p)));
  }

  async makeDefault(userId: string, id: string): Promise<BodyPhoto> {
    await this.findOwned(userId, id);
    const [, photo] = await this.prisma.$transaction([
      this.prisma.bodyPhoto.updateMany({ where: { userId, isDefault: true }, data: { isDefault: false } }),
      this.prisma.bodyPhoto.update({ where: { id }, data: { isDefault: true } }),
    ]);
    return this.toBodyPhoto(photo);
  }

  /** Deletes the photo, its try-ons (cascade) and their images. */
  async remove(userId: string, id: string): Promise<void> {
    const photo = await this.findOwned(userId, id);
    const tryOns = await this.prisma.tryOn.findMany({ where: { bodyPhotoId: id }, select: { resultKey: true } });

    await this.prisma.bodyPhoto.delete({ where: { id } });
    if (photo.isDefault) {
      // Promote the newest remaining photo, so try-on keeps working.
      const next = await this.prisma.bodyPhoto.findFirst({ where: { userId }, orderBy: { createdAt: 'desc' } });
      if (next) await this.prisma.bodyPhoto.update({ where: { id: next.id }, data: { isDefault: true } });
    }

    for (const key of [photo.key, ...tryOns.map((t) => t.resultKey)]) {
      if (!key) continue;
      await this.storage.delete(key).catch((error: unknown) => this.logger.warn(`Could not delete ${key}: ${String(error)}`));
    }
  }

  /** The given photo, or the default one, or a 400 if the user has none. */
  async resolve(userId: string, id?: string): Promise<BodyPhotoModel> {
    if (id) return this.findOwned(userId, id);
    const photo = await this.prisma.bodyPhoto.findFirst({ where: { userId }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }] });
    if (!photo) throw new BadRequestException('Add a full-body photo in your profile first');
    return photo;
  }

  private async findOwned(userId: string, id: string): Promise<BodyPhotoModel> {
    const photo = await this.prisma.bodyPhoto.findFirst({ where: { id, userId } });
    if (!photo) throw new NotFoundException('Body photo not found');
    return photo;
  }

  private async toBodyPhoto(photo: BodyPhotoModel): Promise<BodyPhoto> {
    return {
      id: photo.id,
      isDefault: photo.isDefault,
      imageUrl: await this.storage.createDownloadUrl(photo.key, VIEW_URL_TTL_SECONDS),
      createdAt: photo.createdAt.toISOString(),
    };
  }
}

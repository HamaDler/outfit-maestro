import type { TryOn } from '@wardrobe/shared';
import type { TryOnModel } from '../generated/prisma/models';
import type { StorageService } from '../storage/storage.service';

/** Database row -> API response. Shared by OutfitsService and TryOnService. */
export async function toTryOn(row: TryOnModel, storage: StorageService): Promise<TryOn> {
  return {
    id: row.id,
    outfitId: row.outfitId,
    bodyPhotoId: row.bodyPhotoId,
    status: row.status,
    imageUrl: row.resultKey ? await storage.createDownloadUrl(row.resultKey) : null,
    createdAt: row.createdAt.toISOString(),
  };
}

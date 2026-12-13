import { Injectable } from '@nestjs/common';
import type { ClothingItem, CreateClothingItemInput } from '@wardrobe/shared';
import type { ClothingItemModel } from '../generated/prisma/models';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Business logic for clothing items. The controller handles HTTP; this class
 * handles data. Keeping them apart means this logic can later be reused (by a
 * job, another module, a test) without going through HTTP.
 */
@Injectable()
export class ItemsService {
  // PrismaService is injectable here without importing PrismaModule,
  // because PrismaModule is @Global.
  constructor(private readonly prisma: PrismaService) {}

  async findAll(): Promise<ClothingItem[]> {
    const items = await this.prisma.clothingItem.findMany({
      orderBy: { createdAt: 'desc' },
    });
    return items.map(toClothingItem);
  }

  async create(input: CreateClothingItemInput): Promise<ClothingItem> {
    // `input` was already validated by the zod schema in the controller,
    // so it's safe to pass straight to the database.
    const item = await this.prisma.clothingItem.create({ data: input });
    return toClothingItem(item);
  }
}

/**
 * Database row -> API response. Converts Dates to ISO strings explicitly, so the
 * return type matches the shared ClothingItem (what clients actually receive).
 * This mapping is also where you'd hide columns clients shouldn't see.
 */
function toClothingItem(item: ClothingItemModel): ClothingItem {
  return {
    ...item,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  };
}

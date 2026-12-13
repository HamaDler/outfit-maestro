import { z } from 'zod';
import type { Category } from './item.js';

/** Where an item sits in an outfit. Mirrors the Slot enum in schema.prisma. */
export const SLOTS = ['TOP', 'BOTTOM', 'SHOES', 'OUTER', 'ACCESSORY', 'ONE_PIECE'] as const;
export type Slot = (typeof SLOTS)[number];
export const slotSchema = z.enum(SLOTS);

/** Which slot an item of each category fills. Bags count as accessories. */
export const SLOT_FOR_CATEGORY: Record<Category, Slot> = {
  TOP: 'TOP',
  BOTTOM: 'BOTTOM',
  DRESS: 'ONE_PIECE',
  OUTERWEAR: 'OUTER',
  SHOES: 'SHOES',
  BAG: 'ACCESSORY',
  ACCESSORY: 'ACCESSORY',
};

import { z } from 'zod';
import type { Category, Item } from './item.js';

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

/** True when the slots make a wearable outfit: top + bottom + shoes, or one-piece + shoes. */
export function isCompleteOutfit(slots: Iterable<Slot>): boolean {
  const s = new Set(slots);
  return s.has('SHOES') && (s.has('ONE_PIECE') || (s.has('TOP') && s.has('BOTTOM')));
}

export const REQUEST_MODES = ['TODAY', 'PROMPT', 'ANCHORED'] as const;
export type RequestMode = (typeof REQUEST_MODES)[number];

/**
 * For outfits built around picked items:
 * NONE = save exactly what was picked (no AI), WARDROBE = fill the rest from
 * the catalog, ALLOW_MISSING = may also suggest items the user doesn't own.
 */
export const FILL_MODES = ['NONE', 'WARDROBE', 'ALLOW_MISSING'] as const;
export type FillMode = (typeof FILL_MODES)[number];

/** Spec limit: at most 3 items the user doesn't own, per outfit. */
export const MAX_MISSING_LIMIT = 3;

/** POST /api/outfits/generate */
export const generateOutfitsSchema = z
  .object({
    mode: z.enum(REQUEST_MODES),
    /** PROMPT mode: free text, e.g. "business meeting". */
    prompt: z.string().trim().min(1).max(500).optional(),
    /** One-off wish for this request ("something bold"); overrides the profile. */
    note: z.string().trim().min(1).max(300).optional(),
    /** YYYY-MM-DD. Defaults to today. Weather is used when a forecast exists. */
    targetDate: z.iso.date().optional(),
    /** The phone's location; falls back to the profile city when absent. */
    location: z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) }).optional(),
    /** Items the user doesn't own allowed per outfit (0 = wardrobe only). */
    maxMissing: z.number().int().min(0).max(MAX_MISSING_LIMIT).default(0),
    /** ANCHORED mode: the picked items, always kept in the result. */
    anchorIds: z.array(z.string().min(1)).max(8).default([]),
    fill: z.enum(FILL_MODES).default('WARDROBE'),
    count: z.number().int().min(1).max(3).default(3),
    /** "Try again, better": uses the stronger (pricier) model. */
    better: z.boolean().default(false),
    /** Recently worn items are left out unless this is true. */
    includeRecentlyWorn: z.boolean().default(false),
  })
  .refine((r) => r.mode !== 'PROMPT' || r.prompt, { message: 'prompt is required in PROMPT mode', path: ['prompt'] })
  .refine((r) => r.mode !== 'ANCHORED' || r.anchorIds.length > 0, {
    message: 'pick at least one item in ANCHORED mode',
    path: ['anchorIds'],
  });
/** What the app sends (defaults optional). */
export type GenerateOutfitsInput = z.input<typeof generateOutfitsSchema>;
/** What the API receives after validation (defaults filled in). */
export type GenerateOutfitsRequest = z.output<typeof generateOutfitsSchema>;

/** POST /api/outfits: save a hand-picked set as an outfit, with no model call. */
export const createOutfitSchema = z.object({
  itemIds: z.array(z.string().min(1)).min(1).max(10),
});
export type CreateOutfitInput = z.infer<typeof createOutfitSchema>;

/** PATCH /api/outfits/:id */
export const updateOutfitSchema = z
  .object({
    saved: z.boolean(),
    /** true = worn today: sets wornOn and every item's lastWornAt. */
    worn: z.literal(true),
  })
  .partial();
export type UpdateOutfitInput = z.infer<typeof updateOutfitSchema>;

/** POST /api/outfits/:id/swap: replace one item with another from the same slot. */
export const swapItemSchema = z.object({
  itemId: z.string().min(1),
  replacementId: z.string().min(1),
});
export type SwapItemInput = z.infer<typeof swapItemSchema>;

/** GET /api/outfits?saved=true */
export const listOutfitsQuerySchema = z.object({
  saved: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
});
export type ListOutfitsQuery = z.infer<typeof listOutfitsQuerySchema>;

export interface WeatherSummary {
  date: string;
  place: string | null;
  tempMinC: number;
  tempMaxC: number;
  precipitationChance: number | null;
  description: string;
}

export interface OutfitItemView {
  slot: Slot;
  pinned: boolean;
  item: Item;
}

export interface MissingPiece {
  id: string;
  slot: Slot;
  description: string;
  category: Category;
  colors: string[];
}

export const TRY_ON_STATUSES = ['QUEUED', 'RUNNING', 'DONE', 'FAILED'] as const;
export type TryOnStatus = (typeof TRY_ON_STATUSES)[number];

export interface TryOn {
  id: string;
  outfitId: string;
  bodyPhotoId: string;
  status: TryOnStatus;
  /** Signed URL of the generated image, once DONE. */
  imageUrl: string | null;
  createdAt: string;
}

export interface Outfit {
  id: string;
  reason: string;
  saved: boolean;
  wornOn: string | null;
  createdAt: string;
  items: OutfitItemView[];
  missing: MissingPiece[];
  /** The latest try-on for this outfit, if any. */
  tryOn: TryOn | null;
}

export interface GenerateOutfitsResponse {
  requestId: string;
  outfits: Outfit[];
  weather: WeatherSummary | null;
  /** false when the outfit was saved without calling a model. */
  usedModel: boolean;
}

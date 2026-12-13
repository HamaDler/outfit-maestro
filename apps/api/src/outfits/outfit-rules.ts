import { type Category, isCompleteOutfit, type Season, SLOT_FOR_CATEGORY, type Slot, type WeatherSummary } from '@wardrobe/shared';
import type { OutfitResult } from '../ai/schemas';

/**
 * Pure outfit rules: no database, no HTTP. Keeping them apart from the
 * service makes them easy to read and to unit test.
 */

/** Meteorological seasons; flipped south of the equator. */
export function seasonFor(date: string, latitude: number | null): Season {
  const month = Number(date.slice(5, 7)); // 1-12
  const north: Season[] = ['WINTER', 'WINTER', 'SPRING', 'SPRING', 'SPRING', 'SUMMER', 'SUMMER', 'SUMMER', 'AUTUMN', 'AUTUMN', 'AUTUMN', 'WINTER'];
  const season = north[month - 1];
  if (latitude === null || latitude >= 0) return season;
  const flip: Record<Season, Season> = { WINTER: 'SUMMER', SUMMER: 'WINTER', SPRING: 'AUTUMN', AUTUMN: 'SPRING' };
  return flip[season];
}

/**
 * Which item warmth levels (1 = very light, 5 = very warm) suit the day's
 * average temperature. Ranges overlap on purpose: a light shirt still works
 * under a coat.
 */
export function warmthRange(weather: WeatherSummary): { min: number; max: number } {
  const avg = (weather.tempMinC + weather.tempMaxC) / 2;
  if (avg >= 24) return { min: 1, max: 2 };
  if (avg >= 17) return { min: 1, max: 3 };
  if (avg >= 10) return { min: 2, max: 4 };
  if (avg >= 3) return { min: 2, max: 5 };
  return { min: 3, max: 5 };
}

/** Categories whose warmth matters for the weather. Shoes and accessories are left alone. */
export const WARMTH_CATEGORIES: Category[] = ['TOP', 'BOTTOM', 'DRESS', 'OUTERWEAR'];

/** Categories that can't be added once the anchors fill a slot. Accessories can always be added. */
export function blockedCategories(anchorSlots: Set<Slot>): Category[] {
  const blocked = new Set<Category>();
  for (const [category, slot] of Object.entries(SLOT_FOR_CATEGORY) as [Category, Slot][]) {
    if (slot !== 'ACCESSORY' && anchorSlots.has(slot)) blocked.add(category);
  }
  // A dress replaces top + bottom, and the other way round.
  if (anchorSlots.has('ONE_PIECE')) blocked.add('TOP').add('BOTTOM');
  if (anchorSlots.has('TOP') || anchorSlots.has('BOTTOM')) blocked.add('DRESS');
  return [...blocked];
}

/**
 * The fewest items the user would have to buy to complete an outfit, given the
 * slots they can fill. 0 = the wardrobe is enough.
 */
export function missingNeeded(available: Set<Slot>): number {
  const shoes = available.has('SHOES') ? 0 : 1;
  const body = available.has('ONE_PIECE') ? 0 : Math.min(1, (available.has('TOP') ? 0 : 1) + (available.has('BOTTOM') ? 0 : 1));
  return shoes + body;
}

export interface CandidateInfo {
  id: string;
  slot: Slot;
}

export interface ValidOutfit {
  reason: string;
  items: { itemId: string; slot: Slot; pinned: boolean }[];
  missing: OutfitResult['outfits'][number]['missing'];
}

/**
 * Checks the model's answer against the rules it was given: never trust model
 * output blindly. Unknown ids are dropped, anchors are added back if left
 * out, and outfits that are still incomplete or have too many missing pieces
 * are rejected with a reason (fed back to the model on a retry).
 */
export function checkOutfits(
  result: OutfitResult,
  known: Map<string, CandidateInfo>,
  anchorIds: string[],
  maxMissing: number,
): { valid: ValidOutfit[]; problems: string[] } {
  const valid: ValidOutfit[] = [];
  const problems: string[] = [];
  const seen = new Set<string>();

  result.outfits.forEach((outfit, index) => {
    const label = `Outfit ${index + 1}`;
    const unknown = outfit.itemIds.filter((id) => !known.has(id));
    if (unknown.length > 0) problems.push(`${label} used ids that are not in the list: ${unknown.join(', ')}`);

    const ids = [...new Set([...anchorIds, ...outfit.itemIds.filter((id) => known.has(id))])];
    const missing = outfit.missing;
    if (outfit.missing.length > maxMissing) {
      problems.push(`${label} had ${outfit.missing.length} missing pieces; at most ${maxMissing} allowed`);
      return;
    }

    const slots = [...ids.map((id) => known.get(id)!.slot), ...missing.map((m) => m.slot)];
    if (!isCompleteOutfit(slots)) {
      problems.push(`${label} is incomplete: it needs TOP + BOTTOM + SHOES, or ONE_PIECE + SHOES`);
      return;
    }

    const signature = [...ids].sort().join(',') + '|' + missing.map((m) => m.description).join(',');
    if (seen.has(signature)) return; // a duplicate of an earlier outfit
    seen.add(signature);

    valid.push({
      reason: outfit.reason.trim() || 'Suggested for you',
      items: ids.map((id) => ({ itemId: id, slot: known.get(id)!.slot, pinned: anchorIds.includes(id) })),
      missing,
    });
  });

  return { valid, problems };
}

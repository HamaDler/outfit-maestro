import { z } from 'zod';

// Allowed values, as `as const` tuples so TypeScript keeps the literal strings.
// They must match the Category / Season enums in apps/api/prisma/schema.prisma:
// the database enforces them too, and rejects anything else.
export const CATEGORIES = ['top', 'bottom', 'outerwear', 'shoes', 'accessory'] as const;
export const SEASONS = ['spring', 'summer', 'autumn', 'winter', 'all_season'] as const;

export const categorySchema = z.enum(CATEGORIES);
export const seasonSchema = z.enum(SEASONS);

export type Category = z.infer<typeof categorySchema>;
export type Season = z.infer<typeof seasonSchema>;

/**
 * What a client sends to create an item (POST /api/items).
 * A zod schema, not just a type: the API runs it on every request body, and the
 * app can run the same checks before sending. Types alone vanish at runtime.
 */
export const createClothingItemSchema = z.object({
  // trim() runs before min(1), so "   " counts as empty.
  name: z.string().trim().min(1, 'Name is required').max(100),
  category: categorySchema,
  color: z.string().trim().min(1, 'Color is required').max(50),
  season: seasonSchema.nullable().optional(),
});

/** Input type, derived from the schema so the two can't drift apart. */
export type CreateClothingItemInput = z.infer<typeof createClothingItemSchema>;

/**
 * An item as the API returns it over JSON. Dates are ISO strings here, because
 * JSON has no Date type: the API's Date objects become strings when serialized.
 */
export interface ClothingItem {
  id: string;
  name: string;
  category: Category;
  color: string;
  season: Season | null;
  createdAt: string;
  updatedAt: string;
}

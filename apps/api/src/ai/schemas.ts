import { CATEGORIES, SLOTS } from '@wardrobe/shared';
import { z } from 'zod';

/**
 * What the outfit model returns (the spec's OutfitResult). Missing pieces also
 * carry a category and colors, because the MissingPiece table stores them.
 * The backend re-checks the answer after parsing (OutfitsService).
 */
export const outfitResultSchema = z.object({
  outfits: z
    .array(
      z.object({
        itemIds: z.array(z.string()).describe('Ids from the candidate list only'),
        missing: z
          .array(
            z.object({
              slot: z.enum(SLOTS),
              description: z.string().describe('A buyable item, e.g. "navy wool blazer"'),
              category: z.enum(CATEGORIES),
              colors: z.array(z.string()).max(3),
            }),
          )
          .describe('Items the user does not own; empty unless allowed'),
        reason: z.string().describe('One short sentence on why this works'),
      }),
    )
    .min(1)
    .max(3),
});
export type OutfitResult = z.infer<typeof outfitResultSchema>;

/** The condensed style profile: a short summary plus the rules it implies. */
export const styleSummarySchema = z.object({
  summary: z.string().describe('At most ~60 words, telegraphic, for another model to read'),
});

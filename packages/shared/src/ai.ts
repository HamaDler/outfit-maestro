import { z } from 'zod';
import { CATEGORIES, SEASONS } from './item.js';

/**
 * What the vision model returns for one clothing photo (the spec's ItemTags).
 * The AI SDK sends this schema to the model and validates the answer against
 * it, so the API never stores a malformed tag. .describe() text is passed to
 * the model as guidance for each field.
 */
export const itemTagsSchema = z.object({
  category: z.enum(CATEGORIES),
  subcategory: z.string().describe('Specific type, lowercase, e.g. "oxford shirt", "chelsea boots", "pleated skirt"'),
  colors: z.array(z.string()).max(3).describe('Main colors, most dominant first, plain lowercase names like "navy", "white"'),
  pattern: z.string().describe('"solid", "striped", "checked", "floral", "graphic", ...'),
  material: z.string().describe('Best guess, e.g. "cotton", "denim", "wool", "leather"'),
  style: z.array(z.string()).describe('Style words such as "casual", "smart", "sporty", "minimal"'),
  formality: z.number().int().min(1).max(5).describe('1 = very casual (gym, lounge) to 5 = formal (suit, gown)'),
  seasons: z.array(z.enum(SEASONS)).describe('Every season it suits'),
  warmth: z.number().int().min(1).max(5).describe('1 = very light (tank top) to 5 = very warm (down coat)'),
});
export type ItemTags = z.infer<typeof itemTagsSchema>;

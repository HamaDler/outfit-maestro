import { z } from 'zod';

/** GET /api/me */
export interface Me {
  id: string;
  name: string;
  email: string;
  /** Fallback location for the weather when the phone's location is off. */
  city: string | null;
}

/** PATCH /api/me. The API checks the city exists (via geocoding) before saving. */
export const updateMeSchema = z.object({
  city: z.string().trim().min(2).max(80).nullable(),
});
export type UpdateMeInput = z.infer<typeof updateMeSchema>;

export const FITS = ['loose', 'regular', 'slim'] as const;
export type Fit = (typeof FITS)[number];

const colorList = z.array(z.string().trim().toLowerCase().min(1).max(30)).max(12);

/**
 * PUT /api/style-profile: the standing "what I like" profile. The free text
 * is condensed once, on save, into a short summary that goes into every
 * outfit request. The quick fields are hard rules, applied as database
 * filters before the model is called.
 */
export const saveStyleProfileSchema = z
  .object({
    rawText: z.string().trim().max(2000),
    avoidColors: colorList,
    favColors: colorList,
    fit: z.enum(FITS).nullable(),
    minFormality: z.number().int().min(1).max(5).nullable(),
    maxFormality: z.number().int().min(1).max(5).nullable(),
    /** Items never to suggest. */
    neverItemIds: z.array(z.string().min(1)).max(500),
  })
  .refine((p) => p.minFormality === null || p.maxFormality === null || p.minFormality <= p.maxFormality, {
    message: 'minFormality must not be above maxFormality',
    path: ['minFormality'],
  });
export type SaveStyleProfileInput = z.infer<typeof saveStyleProfileSchema>;

export interface StyleProfile extends SaveStyleProfileInput {
  /** The condensed version sent to the outfit model; null until condensed. */
  summary: string | null;
  updatedAt: string | null;
}

import { z } from 'zod';
import { UPLOAD_CONTENT_TYPES } from './item.js';

/** POST /api/body-photos/upload-url */
export const bodyPhotoUploadUrlSchema = z.object({
  contentType: z.enum(UPLOAD_CONTENT_TYPES),
});

/** POST /api/body-photos: register an uploaded full-body photo. */
export const createBodyPhotoSchema = z.object({
  key: z.string().min(1).max(300),
  isDefault: z.boolean().default(false),
});
export type CreateBodyPhotoInput = z.input<typeof createBodyPhotoSchema>;
export type CreateBodyPhotoRequest = z.output<typeof createBodyPhotoSchema>;

export interface BodyPhoto {
  id: string;
  isDefault: boolean;
  /** Short-lived signed URL: body photos are private. */
  imageUrl: string;
  createdAt: string;
}

/** PATCH /api/body-photos/:id: make this the default photo for try-ons. */
export const updateBodyPhotoSchema = z.object({
  isDefault: z.literal(true),
});
export type UpdateBodyPhotoInput = z.infer<typeof updateBodyPhotoSchema>;

/** POST /api/outfits/:id/try-on. Uses the default body photo when omitted. */
export const createTryOnSchema = z.object({
  bodyPhotoId: z.string().min(1).optional(),
});
export type CreateTryOnInput = z.infer<typeof createTryOnSchema>;

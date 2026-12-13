import { z } from 'zod';

// Allowed values, as `as const` tuples so TypeScript keeps the literal strings.
// They mirror the enums in apps/api/prisma/schema.prisma. The API maps database
// rows to these types, so if the two ever drift apart the API stops compiling.
export const CATEGORIES = ['TOP', 'BOTTOM', 'DRESS', 'OUTERWEAR', 'SHOES', 'BAG', 'ACCESSORY'] as const;
export const SEASONS = ['SPRING', 'SUMMER', 'AUTUMN', 'WINTER'] as const;
export const ITEM_STATUSES = ['PROCESSING', 'READY', 'FAILED'] as const;

export type Category = (typeof CATEGORIES)[number];
export type Season = (typeof SEASONS)[number];
export type ItemStatus = (typeof ITEM_STATUSES)[number];

// Photo types the API will sign an upload for, and the size limit it enforces
// after the upload (a presigned PUT URL can't limit size by itself).
export const UPLOAD_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type UploadContentType = (typeof UPLOAD_CONTENT_TYPES)[number];
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

/** POST /api/items/upload-url: step 1 of adding an item. */
export const uploadUrlRequestSchema = z.object({
  contentType: z.enum(UPLOAD_CONTENT_TYPES),
});
export type UploadUrlRequest = z.infer<typeof uploadUrlRequestSchema>;

export interface UploadUrlResponse {
  /** Where the photo will live in storage. Send it back in step 3. */
  key: string;
  /** Step 2: PUT the photo bytes here, with the same Content-Type. */
  uploadUrl: string;
  expiresAt: string;
}

/** POST /api/items: step 3, after the upload succeeded. */
export const createItemSchema = z.object({
  key: z.string().min(1).max(300),
});
export type CreateItemInput = z.infer<typeof createItemSchema>;

/**
 * An item as the API returns it. Storage keys and the raw AI output stay on
 * the server; the client gets a short-lived signed URL to show the photo.
 */
export interface Item {
  id: string;
  status: ItemStatus;
  imageUrl: string;
  category: Category | null;
  subcategory: string | null;
  colors: string[];
  pattern: string | null;
  material: string | null;
  style: string[];
  formality: number | null;
  seasons: Season[];
  warmth: number | null;
  userEdited: boolean;
  lastWornAt: string | null;
  createdAt: string;
}

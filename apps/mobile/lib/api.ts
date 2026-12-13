import {
  type HealthCheckResponse,
  type Item,
  UPLOAD_CONTENT_TYPES,
  type UploadContentType,
  type UploadUrlResponse,
} from '@wardrobe/shared';
import { authClient } from './auth-client';
import { apiUrl } from './config';

/** An HTTP error from the API, carrying Nest's error messages for display. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly messages: string[],
  ) {
    super(messages.join('\n') || `HTTP ${status}`);
  }
}

/** fetch + session cookie + JSON + error handling, shared by every endpoint below. */
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  // The session cookie Better Auth stored at sign-in. The API's AuthGuard
  // reads it to know who is calling; without it, protected routes answer 401.
  const cookie = await authClient.getCookie();
  const res = await fetch(apiUrl(path), {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
      ...init?.headers,
    },
    // "omit" stops the native networking layer from adding cookies of its own
    // on top of the Cookie header set above.
    credentials: 'omit',
  });
  const body: unknown = await res.json().catch(() => null);

  if (!res.ok) {
    // Nest error bodies look like { message: string | string[], error, statusCode }.
    const message = (body as { message?: unknown } | null)?.message;
    const messages = Array.isArray(message) ? message.map(String) : message ? [String(message)] : [];
    throw new ApiError(res.status, messages);
  }
  return body as T;
}

/** TanStack Query cache key for the items list, shared by every screen that reads or changes it. */
export const ITEMS_QUERY_KEY = ['items'] as const;

export function fetchItems(): Promise<Item[]> {
  return request<Item[]>('/items');
}

export interface PickedPhoto {
  uri: string;
  mimeType?: string | null;
}

/**
 * Adds an item from a photo on the phone, in the three steps the API expects:
 * ask for a signed URL, upload straight to storage, then register the item.
 */
export async function addItemFromPhoto(photo: PickedPhoto): Promise<Item> {
  const contentType = (photo.mimeType ?? 'image/jpeg') as UploadContentType;
  if (!UPLOAD_CONTENT_TYPES.includes(contentType)) {
    throw new Error(`Unsupported photo type: ${contentType}`);
  }

  // 1. The API decides where the photo goes and signs a URL for it.
  const { key, uploadUrl } = await request<UploadUrlResponse>('/items/upload-url', {
    method: 'POST',
    body: JSON.stringify({ contentType }),
  });

  // 2. Upload the bytes straight to storage (not through the API). No Cookie
  //    header: the signature in the URL is the permission.
  const file = await (await fetch(photo.uri)).blob();
  const upload = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': contentType },
    body: file,
  });
  if (!upload.ok) {
    throw new Error(`Photo upload failed (HTTP ${upload.status})`);
  }

  // 3. Tell the API the upload is done; it checks the file and creates the item.
  return request<Item>('/items', { method: 'POST', body: JSON.stringify({ key }) });
}

export async function fetchReadiness(): Promise<HealthCheckResponse> {
  const res = await fetch(apiUrl('/health/ready'));

  // Terminus answers 503 with the same JSON body when a check (the DB) is down.
  // That is valid data to show, so only other statuses count as errors.
  if (res.status !== 200 && res.status !== 503) {
    throw new Error(`Unexpected response: HTTP ${res.status}`);
  }
  return (await res.json()) as HealthCheckResponse;
}

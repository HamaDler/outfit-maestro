import type {
  BodyPhoto,
  CreateOutfitInput,
  GenerateOutfitsInput,
  GenerateOutfitsResponse,
  HealthCheckResponse,
  Item,
  ListItemsQuery,
  Me,
  Outfit,
  SaveStyleProfileInput,
  StyleProfile,
  SwapItemInput,
  TryOn,
  UpdateItemInput,
  UpdateMeInput,
  UpdateOutfitInput,
  UploadContentType,
  UploadUrlResponse,
} from '@wardrobe/shared';
import { fetch as expoFetch } from 'expo/fetch';
import { File } from 'expo-file-system';
import { UPLOAD_CONTENT_TYPES } from '@wardrobe/shared';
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
  // 204 No Content (e.g. DELETE) has no body: json() fails, which is fine.
  const body: unknown = await res.json().catch(() => null);

  if (!res.ok) {
    // Nest error bodies look like { message: string | string[], error, statusCode }.
    const message = (body as { message?: unknown } | null)?.message;
    const messages = Array.isArray(message) ? message.map(String) : message ? [String(message)] : [];
    throw new ApiError(res.status, messages);
  }
  return body as T;
}

const json = (method: string, data?: unknown): RequestInit => ({
  method,
  body: data === undefined ? undefined : JSON.stringify(data),
});

/**
 * TanStack Query cache keys. Keys are arrays, and invalidating a prefix
 * (['items']) also invalidates everything under it (['items', id]).
 */
export const queryKeys = {
  items: ['items'] as const,
  itemList: (filters: ListItemsQuery) => ['items', 'list', filters] as const,
  item: (id: string) => ['items', 'one', id] as const,
  outfits: ['outfits'] as const,
  outfitList: (saved?: boolean) => ['outfits', 'list', saved ?? 'all'] as const,
  outfit: (id: string) => ['outfits', 'one', id] as const,
  me: ['me'] as const,
  styleProfile: ['style-profile'] as const,
  bodyPhotos: ['body-photos'] as const,
  tryOn: (id: string) => ['try-ons', id] as const,
};

// ---- Items ----

export function fetchItems(filters: ListItemsQuery = {}): Promise<Item[]> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, String(value));
  const query = params.toString();
  return request<Item[]>(`/items${query ? `?${query}` : ''}`);
}

export const fetchItem = (id: string) => request<Item>(`/items/${id}`);
export const updateItem = (id: string, input: UpdateItemInput) => request<Item>(`/items/${id}`, json('PATCH', input));
export const deleteItem = (id: string) => request<void>(`/items/${id}`, json('DELETE'));
export const retagItem = (id: string) => request<Item>(`/items/${id}/retag`, json('POST'));

export interface PickedPhoto {
  uri: string;
  mimeType?: string | null;
}

/**
 * Uploads a photo in the two steps the API expects for every photo: ask
 * for a signed URL, then upload straight to storage. Returns the storage key
 * to register with the matching POST.
 */
async function uploadPhoto(uploadUrlPath: string, photo: PickedPhoto): Promise<string> {
  const contentType = (photo.mimeType ?? 'image/jpeg') as UploadContentType;
  if (!UPLOAD_CONTENT_TYPES.includes(contentType)) {
    throw new Error(`Unsupported photo type: ${contentType}`);
  }

  // 1. The API decides where the photo goes and signs a URL for it.
  const { key, uploadUrl } = await request<UploadUrlResponse>(uploadUrlPath, json('POST', { contentType }));

  // 2. Upload the bytes straight to storage (not through the API). No Cookie
  //    header: the signature in the URL is the permission.
  //    fetch() can't read local file:// URIs (it answers "File not found"
  //    instead of throwing), so read the photo with expo-file-system. Its
  //    File is a Blob that expo/fetch streams as the request body.
  const file = new File(photo.uri);
  if (!file.exists || file.size === 0) throw new Error('Could not read the photo on this phone');
  const upload = await expoFetch(uploadUrl, { method: 'PUT', headers: { 'Content-Type': contentType }, body: file });
  if (!upload.ok) throw new Error(`Photo upload failed (HTTP ${upload.status})`);
  return key;
}

/** 3. Tell the API the upload is done; it checks the file and creates the item. */
export async function addItemFromPhoto(photo: PickedPhoto): Promise<Item> {
  const key = await uploadPhoto('/items/upload-url', photo);
  return request<Item>('/items', json('POST', { key }));
}

// ---- Outfits ----

export const generateOutfits = (input: GenerateOutfitsInput) =>
  request<GenerateOutfitsResponse>('/outfits/generate', json('POST', input));
export const createOutfit = (input: CreateOutfitInput) => request<Outfit>('/outfits', json('POST', input));
export const fetchOutfits = (saved?: boolean) =>
  request<Outfit[]>(`/outfits${saved === undefined ? '' : `?saved=${saved}`}`);
export const fetchOutfit = (id: string) => request<Outfit>(`/outfits/${id}`);
export const updateOutfit = (id: string, input: UpdateOutfitInput) =>
  request<Outfit>(`/outfits/${id}`, json('PATCH', input));
export const swapOutfitItem = (id: string, input: SwapItemInput) =>
  request<Outfit>(`/outfits/${id}/swap`, json('POST', input));

// ---- Try-on ----

export const requestTryOn = (outfitId: string, bodyPhotoId?: string) =>
  request<TryOn>(`/outfits/${outfitId}/try-on`, json('POST', { bodyPhotoId }));
export const fetchTryOn = (id: string) => request<TryOn>(`/try-ons/${id}`);

export const fetchBodyPhotos = () => request<BodyPhoto[]>('/body-photos');
export async function addBodyPhoto(photo: PickedPhoto): Promise<BodyPhoto> {
  const key = await uploadPhoto('/body-photos/upload-url', photo);
  return request<BodyPhoto>('/body-photos', json('POST', { key }));
}
export const makeDefaultBodyPhoto = (id: string) =>
  request<BodyPhoto>(`/body-photos/${id}`, json('PATCH', { isDefault: true }));
export const deleteBodyPhoto = (id: string) => request<void>(`/body-photos/${id}`, json('DELETE'));

// ---- Profile ----

export const fetchMe = () => request<Me>('/me');
export const updateMe = (input: UpdateMeInput) => request<Me>('/me', json('PATCH', input));
export const fetchStyleProfile = () => request<StyleProfile>('/style-profile');
export const saveStyleProfile = (input: SaveStyleProfileInput) =>
  request<StyleProfile>('/style-profile', json('PUT', input));

// ---- Health ----

export async function fetchReadiness(): Promise<HealthCheckResponse> {
  const res = await fetch(apiUrl('/health/ready'));

  // Terminus answers 503 with the same JSON body when a check is down.
  // That is valid data to show, so only other statuses count as errors.
  if (res.status !== 200 && res.status !== 503) {
    throw new Error(`Unexpected response: HTTP ${res.status}`);
  }
  return (await res.json()) as HealthCheckResponse;
}

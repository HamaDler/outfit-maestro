import type { ClothingItem, CreateClothingItemInput, HealthCheckResponse } from '@wardrobe/shared';

// Must be written exactly as `process.env.EXPO_PUBLIC_...`: Expo replaces this
// expression with the value at bundle time, and won't with destructuring or [''].
const API_URL = process.env.EXPO_PUBLIC_API_URL;

/** An HTTP error from the API, carrying Nest's error messages for display. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly messages: string[],
  ) {
    super(messages.join('\n') || `HTTP ${status}`);
  }
}

function apiUrl(path: string): string {
  if (!API_URL) {
    throw new Error('EXPO_PUBLIC_API_URL is not set. Copy apps/mobile/.env.example to .env.');
  }
  return `${API_URL}${path}`;
}

/** fetch + JSON + error handling, shared by every endpoint below. */
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(apiUrl(path), {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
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

export function fetchItems(): Promise<ClothingItem[]> {
  return request<ClothingItem[]>('/items');
}

export function createItem(input: CreateClothingItemInput): Promise<ClothingItem> {
  return request<ClothingItem>('/items', { method: 'POST', body: JSON.stringify(input) });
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

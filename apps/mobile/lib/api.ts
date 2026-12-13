import type { HealthCheckResponse } from '@wardrobe/shared';

// Must be written exactly as `process.env.EXPO_PUBLIC_...`: Expo replaces this
// expression with the value at bundle time, and won't with destructuring or [''].
const API_URL = process.env.EXPO_PUBLIC_API_URL;

export async function fetchReadiness(): Promise<HealthCheckResponse> {
  if (!API_URL) {
    throw new Error('EXPO_PUBLIC_API_URL is not set. Copy apps/mobile/.env.example to .env.');
  }

  const res = await fetch(`${API_URL}/health/ready`);

  // Terminus answers 503 with the same JSON body when a check (the DB) is down.
  // That is valid data to show, so only other statuses count as errors.
  if (res.status !== 200 && res.status !== 503) {
    throw new Error(`Unexpected response: HTTP ${res.status}`);
  }
  return (await res.json()) as HealthCheckResponse;
}

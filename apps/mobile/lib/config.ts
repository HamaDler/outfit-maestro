// Must be written exactly as `process.env.EXPO_PUBLIC_...`: Expo replaces this
// expression with the value at bundle time, and won't with destructuring or [''].
const API_URL = process.env.EXPO_PUBLIC_API_URL;

export function apiUrl(path: string): string {
  if (!API_URL) {
    throw new Error('EXPO_PUBLIC_API_URL is not set. Copy apps/mobile/.env.example to .env.');
  }
  return `${API_URL}${path}`;
}

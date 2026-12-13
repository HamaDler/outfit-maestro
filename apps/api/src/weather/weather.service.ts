import { Injectable, Logger } from '@nestjs/common';
import type { WeatherSummary } from '@wardrobe/shared';

export interface Place {
  name: string;
  latitude: number;
  longitude: number;
}

interface Forecast {
  daily: {
    time: string[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_probability_max: (number | null)[];
    weather_code: number[];
  };
}

const CACHE_TTL_MS = 30 * 60 * 1000;

/**
 * Daily forecasts from Open-Meteo: free and keyless, 16 days ahead.
 * Note its free tier is for non-commercial use; a launched app needs its paid
 * plan or another provider (only this file would change).
 *
 * The spec mentions weather "as a tool" the model can call. Fetching it in
 * code before the model call is cheaper and more predictable: one model round
 * trip instead of two, and the forecast is always there.
 */
@Injectable()
export class WeatherService {
  private readonly logger = new Logger(WeatherService.name);
  // Small in-memory caches: forecasts change slowly, and many requests share a city.
  private readonly forecasts = new Map<string, { at: number; data: Forecast }>();
  private readonly places = new Map<string, Place | null>();

  /** City name -> coordinates, or null if no such place. */
  async geocode(city: string): Promise<Place | null> {
    const cacheKey = city.trim().toLowerCase();
    if (this.places.has(cacheKey)) return this.places.get(cacheKey) ?? null;
    const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
    url.search = new URLSearchParams({ name: city.trim(), count: '1', language: 'en', format: 'json' }).toString();
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`Geocoding failed: HTTP ${res.status}`);
    const body = (await res.json()) as { results?: { name: string; country?: string; latitude: number; longitude: number }[] };
    const hit = body.results?.[0];
    const place = hit
      ? { name: hit.country ? `${hit.name}, ${hit.country}` : hit.name, latitude: hit.latitude, longitude: hit.longitude }
      : null;
    this.places.set(cacheKey, place);
    return place;
  }

  /**
   * The forecast for one day (YYYY-MM-DD, local to the place), or null when
   * it's beyond the forecast range or the weather service is unreachable:
   * outfits still work without weather.
   */
  async forDate(place: Place, date: string): Promise<WeatherSummary | null> {
    try {
      const forecast = await this.fetchForecast(place);
      const i = forecast.daily.time.indexOf(date);
      if (i === -1) return null;
      return {
        date,
        place: place.name,
        tempMinC: Math.round(forecast.daily.temperature_2m_min[i]),
        tempMaxC: Math.round(forecast.daily.temperature_2m_max[i]),
        precipitationChance: forecast.daily.precipitation_probability_max[i] ?? null,
        description: describeWeatherCode(forecast.daily.weather_code[i]),
      };
    } catch (error) {
      this.logger.warn(`Weather unavailable: ${String(error)}`);
      return null;
    }
  }

  private async fetchForecast(place: Place): Promise<Forecast> {
    // Rounded to 2 decimals (~1 km): precise enough for weather, and the exact
    // location of the user isn't sent to a third party.
    const lat = place.latitude.toFixed(2);
    const lon = place.longitude.toFixed(2);
    const cacheKey = `${lat},${lon}`;
    const cached = this.forecasts.get(cacheKey);
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.data;

    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.search = new URLSearchParams({
      latitude: lat,
      longitude: lon,
      daily: 'temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code',
      timezone: 'auto',
      forecast_days: '16',
    }).toString();
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`Forecast failed: HTTP ${res.status}`);
    const data = (await res.json()) as Forecast;
    this.forecasts.set(cacheKey, { at: Date.now(), data });
    return data;
  }
}

/** WMO weather codes (what Open-Meteo returns) in plain words. */
function describeWeatherCode(code: number): string {
  if (code === 0) return 'clear';
  if (code <= 3) return 'partly cloudy';
  if (code <= 48) return 'fog';
  if (code <= 57) return 'drizzle';
  if (code <= 67) return 'rain';
  if (code <= 77) return 'snow';
  if (code <= 82) return 'rain showers';
  if (code <= 86) return 'snow showers';
  return 'thunderstorm';
}

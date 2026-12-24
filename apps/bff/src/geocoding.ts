import { Place } from '@day24/contract';
import { z } from 'zod';
import { searchPlaces } from './catalog.js';

const GeocodingResponse = z.object({
  results: z.array(z.object({
    id: z.number().int(),
    name: z.string().min(1),
    latitude: z.number(),
    longitude: z.number(),
    timezone: z.string().min(1),
    admin1: z.string().optional(),
    country: z.string().optional(),
  })).optional(),
});

const TimezoneResponse = z.object({
  timezone: z.string().min(1),
});

/** 用坐标向 Open-Meteo 要 IANA 时区。失败时返回 null，由调用方回退。 */
export async function resolveCoordinateTimezone(lat: number, lon: number, fetcher: typeof fetch = fetch): Promise<string | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  try {
    const params = new URLSearchParams({
      latitude: String(lat),
      longitude: String(lon),
      current: 'temperature_2m',
      timezone: 'auto',
    });
    const response = await fetcher(`https://api.open-meteo.com/v1/forecast?${params}`, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(4500),
    });
    if (!response.ok) return null;
    const payload = TimezoneResponse.safeParse(await response.json());
    return payload.success ? payload.data.timezone : null;
  } catch {
    return null;
  }
}

/** Global city search for non-commercial previews, with an offline local fallback. */
export async function searchGlobalPlaces(query: string, fetcher: typeof fetch = fetch) {
  const term = query.trim();
  const local = searchPlaces(term);
  if (term.length < 2) return local;

  try {
    const params = new URLSearchParams({ name: term, count: '10', language: 'zh', format: 'json' });
    const response = await fetcher(`https://geocoding-api.open-meteo.com/v1/search?${params}`, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(4500),
    });
    if (!response.ok) throw new Error(`geocoding ${response.status}`);
    const payload = GeocodingResponse.parse(await response.json());
    const remote = (payload.results ?? []).flatMap(item => {
      const place = Place.safeParse({
        id: `om-${item.id}`,
        name: item.name,
        admin: [...new Set([item.admin1, item.country].filter(Boolean))].join(' · ') || undefined,
        lat: item.latitude,
        lon: item.longitude,
        tz: item.timezone,
      });
      return place.success ? [place.data] : [];
    });
    return [...local, ...remote].filter((place, index, places) =>
      places.findIndex(candidate => candidate.lat.toFixed(2) === place.lat.toFixed(2) && candidate.lon.toFixed(2) === place.lon.toFixed(2)) === index,
    ).slice(0, 10);
  } catch {
    return local;
  }
}

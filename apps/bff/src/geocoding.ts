import { Place } from '@day24/contract';
import { toSimplifiedChinese } from '@day24/core';
import { z } from 'zod';
import { matchesPlaceExactly, searchPlaces } from './catalog.js';

const GeocodingResponse = z.object({
  results: z.array(z.object({
    id: z.number().int(),
    name: z.string().min(1),
    latitude: z.number(),
    longitude: z.number(),
    timezone: z.string().min(1),
    admin1: z.string().optional(),
    country: z.string().optional(),
    feature_code: z.string().nullable().optional(),
    population: z.number().finite().nonnegative().nullable().optional(),
  })).optional(),
});

const TimezoneResponse = z.object({
  timezone: z.string().min(1),
});

/**
 * Open-Meteo/GeoNames stores many international cities under their local or
 * English name. Chinese readers should still be able to find the common
 * destinations without knowing that upstream index.
 */
const INTERNATIONAL_CITY_QUERY_ALIASES: Readonly<Record<string, string>> = {
  '纽约': 'New York',
  '洛杉矶': 'Los Angeles',
  '旧金山': 'San Francisco',
  '西雅图': 'Seattle',
  '华盛顿': 'Washington',
  '芝加哥': 'Chicago',
  '波士顿': 'Boston',
  '多伦多': 'Toronto',
  '温哥华': 'Vancouver',
  '蒙特利尔': 'Montreal',
  '伦敦': 'London',
  '巴黎': 'Paris',
  '柏林': 'Berlin',
  '慕尼黑': 'Munich',
  '罗马': 'Rome',
  '米兰': 'Milan',
  '马德里': 'Madrid',
  '巴塞罗那': 'Barcelona',
  '阿姆斯特丹': 'Amsterdam',
  '苏黎世': 'Zurich',
  '维也纳': 'Vienna',
  '布拉格': 'Prague',
  '莫斯科': 'Moscow',
  '伊斯坦布尔': 'Istanbul',
  '首尔': 'Seoul',
  '釜山': 'Busan',
  '仁川': 'Incheon',
  '大邱': 'Daegu',
  '大田': 'Daejeon',
  '光州': 'Gwangju',
  '济州': 'Jeju',
  '曼谷': 'Bangkok',
  '吉隆坡': 'Kuala Lumpur',
  '雅加达': 'Jakarta',
  '马尼拉': 'Manila',
  '河内': 'Hanoi',
  '胡志明市': 'Ho Chi Minh City',
  '悉尼': 'Sydney',
  '墨尔本': 'Melbourne',
  '布里斯班': 'Brisbane',
  '珀斯': 'Perth',
  '奥克兰': 'Auckland',
  '惠灵顿': 'Wellington',
  '迪拜': 'Dubai',
  '多哈': 'Doha',
  '开罗': 'Cairo',
  '开普敦': 'Cape Town',
  '约翰内斯堡': 'Johannesburg',
  '圣保罗': 'Sao Paulo',
  '里约热内卢': 'Rio de Janeiro',
  '墨西哥城': 'Mexico City',
  '布宜诺斯艾利斯': 'Buenos Aires',
  '檀香山': 'Honolulu',
  '雪梨': 'Sydney',
  '三藩市': 'San Francisco',
  '拉斯维加斯': 'Las Vegas',
  '休斯顿': 'Houston',
  '大阪': 'Osaka',
  '大坂': 'Osaka',
  '东京': 'Tokyo',
  '京都': 'Kyoto',
  '名古屋': 'Nagoya',
  '横滨': 'Yokohama',
  '神户': 'Kobe',
  '札幌': 'Sapporo',
  '福冈': 'Fukuoka',
  '广岛': 'Hiroshima',
  '长崎': 'Nagasaki',
  '那霸': 'Naha',
  '冲绳': 'Okinawa',
  '仙台': 'Sendai',
  '奈良': 'Nara',
  '熊本': 'Kumamoto',
  '鹿儿岛': 'Kagoshima',
};

function remoteGeocodingQuery(term: string): string {
  return INTERNATIONAL_CITY_QUERY_ALIASES[toSimplifiedChinese(term)] ?? term;
}

const CITY_FEATURE_CODE = /^PPL(?:A[2-5]?|C|F|G|L|R|S|X)?$/u;
const SAME_PLACE_RADIUS_KM = 25;
const EARTH_RADIUS_KM = 6371;

function isCityFeature(code: string | null | undefined): boolean {
  return !code || CITY_FEATURE_CODE.test(code);
}

function distanceKm(a: Pick<Place, 'lat' | 'lon'>, b: Pick<Place, 'lat' | 'lon'>): number {
  const toRadians = (degrees: number) => degrees * Math.PI / 180;
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);
  const deltaLat = lat2 - lat1;
  const deltaLon = toRadians(b.lon - a.lon);
  const h = Math.sin(deltaLat / 2) ** 2
    + Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
}

function localityKey(name: string): string {
  return toSimplifiedChinese(name).normalize('NFKC').trim().toLocaleLowerCase().replace(/\s+/gu, '').replace(/市$/u, '');
}

function samePlace(a: Place, b: Place): boolean {
  if (a.id === b.id) return true;
  return a.tz === b.tz && localityKey(a.name) === localityKey(b.name) && distanceKm(a, b) <= SAME_PLACE_RADIUS_KM;
}

function dedupePlaces(places: Place[]): Place[] {
  const unique: Place[] = [];
  for (const place of places) {
    if (!unique.some((existing) => samePlace(existing, place))) unique.push(place);
  }
  return unique.slice(0, 10);
}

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
  if (local.some((place) => matchesPlaceExactly(place, term))) return local;

  try {
    const params = new URLSearchParams({ name: remoteGeocodingQuery(term), count: '10', language: 'zh', format: 'json' });
    const response = await fetcher(`https://geocoding-api.open-meteo.com/v1/search?${params}`, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(4500),
    });
    if (!response.ok) throw new Error(`geocoding ${response.status}`);
    const payload = GeocodingResponse.parse(await response.json());
    const remote = (payload.results ?? [])
      .filter((item) => isCityFeature(item.feature_code))
      .flatMap(item => {
      const place = Place.safeParse({
        id: `om-${item.id}`,
        name: toSimplifiedChinese(item.name),
        admin: [
          ...new Set(
            [item.admin1, item.country]
              .filter((value): value is string => Boolean(value))
              .map(toSimplifiedChinese),
          ),
        ].join(' · ') || undefined,
        lat: item.latitude,
        lon: item.longitude,
        tz: item.timezone,
      });
      return place.success ? [place.data] : [];
    });
    return dedupePlaces([...local, ...remote]);
  } catch {
    return local;
  }
}

import type { Place } from '@day24/contract';
import { toSimplifiedChinese } from '@day24/core';

const SAME_PLACE_RADIUS_KM = 25;
const EARTH_RADIUS_KM = 6371;
const ADMIN_SUFFIX = /(?:特别行政区|自治区|省|市)$/u;
const GEO_LOCALITY_ALIASES = new Map([
  ['singapore', '新加坡'],
  ['newyork', '纽约'],
  ['newyorkcity', '纽约'],
]);

/** Built-in Hong Kong once shared Haikou's `hk` ID; the timezone distinguishes legacy records. */
export function canonicalPlaceId(id: string, timezone: string | undefined): string {
  if (id !== 'hk') return id;
  return timezone === 'Asia/Hong_Kong' ? 'hongkong' : 'haikou';
}

function cleanPlaceText(value: string | undefined): string | undefined {
  const cleaned = toSimplifiedChinese(value?.trim() ?? '').replace(/\s+/gu, ' ');
  return cleaned || undefined;
}

export function canonicalPlace(place: Place): Place {
  const id = canonicalPlaceId(place.id, place.tz);
  const name = cleanPlaceText(place.name) ?? place.name;
  const admin = cleanPlaceText(place.admin);
  if (id === place.id && name === place.name && admin === place.admin) return place;
  return { ...place, id, name, admin };
}

function localityKey(name: string): string {
  const key = toSimplifiedChinese(name)
    .normalize('NFKC')
    .trim()
    .toLocaleLowerCase()
    .replace(/\s+/gu, '')
    .replace(/市$/u, '');
  return GEO_LOCALITY_ALIASES.get(key) ?? key;
}

function adminRegionKey(admin: string | undefined): string | undefined {
  const cleaned = cleanPlaceText(admin);
  const first = cleaned?.split('·')[0]?.trim();
  if (!first) return undefined;
  const key = first
    .toLocaleLowerCase()
    .replace(/\s+/gu, '')
    .replace(ADMIN_SUFFIX, '');
  return GEO_LOCALITY_ALIASES.get(key) ?? key;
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

export function isWithinSamePlaceRadius(
  a: Pick<Place, 'lat' | 'lon'>,
  b: Pick<Place, 'lat' | 'lon'>,
): boolean {
  return distanceKm(a, b) <= SAME_PLACE_RADIUS_KM;
}

function matchingAdmins(a: string | undefined, b: string | undefined): boolean {
  const regionA = adminRegionKey(a);
  const regionB = adminRegionKey(b);
  if (!regionA || !regionB) return true;
  return regionA === regionB || regionA.includes(regionB) || regionB.includes(regionA);
}

function sameCanonicalPlace(a: Place, b: Place): boolean {
  if (a.id === b.id) return true;
  if (a.tz !== b.tz) return false;
  if (!localityKey(a.name) || localityKey(a.name) !== localityKey(b.name)) return false;
  if (distanceKm(a, b) > SAME_PLACE_RADIUS_KM) return false;
  return matchingAdmins(a.admin, b.admin);
}

/** 同名同城可能来自搜索目录或定位坐标，归并时以名称、时区、行政区与距离共同判断。 */
export function samePlace(a: Place, b: Place): boolean {
  return sameCanonicalPlace(canonicalPlace(a), canonicalPlace(b));
}

function mergeMatchedPlace(existing: Place, candidate: Place): Place {
  if (existing.admin || !candidate.admin) return existing;
  return { ...existing, admin: candidate.admin };
}

/** 归并同城记录并稳定保留首次出现的位置与顺序。 */
export function normalizeSavedPlaces(places: Place[]): Place[] {
  const merged: Place[] = [];
  for (const input of places) {
    const candidate = canonicalPlace(input);
    const matchIndex = merged.findIndex((existing) => sameCanonicalPlace(existing, candidate));
    if (matchIndex >= 0) {
      merged[matchIndex] = mergeMatchedPlace(merged[matchIndex]!, candidate);
    } else {
      merged.push(candidate);
    }
  }
  return merged;
}

/**
 * 持久化恢复时让当前城市指向归并后的收藏记录，避免同城出现两个活动 ID。
 * 当前城市携带最新定位坐标时保留坐标，只复用收藏记录的稳定身份与文案。
 */
export function reconcilePlaceIdentity(place: Place, places: Place[]): { place: Place; places: Place[] } {
  const normalized = normalizeSavedPlaces(places);
  const current = canonicalPlace(place);
  const matched = normalized.find((item) => sameCanonicalPlace(item, current));
  if (matched && (matched.lat !== current.lat || matched.lon !== current.lon)) {
    return { places: normalized, place: { ...matched, lat: current.lat, lon: current.lon } };
  }
  return {
    places: normalized,
    place: matched ?? current,
  };
}

/** 城市副标题只在有行政区信息时展示，避免把 IANA 时区串直接露给用户。 */
export function placeSubtitle(place: Pick<Place, 'admin'>): string | undefined {
  return cleanPlaceText(place.admin);
}

/** Keep pre-migration offline snapshots readable for the exact same coordinates. */
export function legacyHongKongSnapshotKey(key: string): string | undefined {
  const parts: unknown = JSON.parse(key);
  if (!Array.isArray(parts) || parts[0] !== 'screen' || parts[1] !== 'hongkong') return undefined;
  return JSON.stringify([parts[0], 'hk', ...parts.slice(2)]);
}

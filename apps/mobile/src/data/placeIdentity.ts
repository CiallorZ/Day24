import type { Place } from '@day24/contract';

/** The original built-in Hong Kong entry shared Haikou's catalog ID. */
export function canonicalPlaceId(id: string, timezone: string | undefined): string {
  return id === 'hk' && timezone === 'Asia/Hong_Kong' ? 'hongkong' : id;
}

export function canonicalPlace(place: Place): Place {
  const id = canonicalPlaceId(place.id, place.tz);
  return id === place.id ? place : { ...place, id };
}

export function normalizeSavedPlaces(places: Place[]): Place[] {
  return Array.from(new Map(places.map(place => {
    const canonical = canonicalPlace(place);
    return [canonical.id, canonical];
  })).values());
}

/** 城市副标题只在有行政区信息时展示，避免把 IANA 时区串直接露给用户。 */
export function placeSubtitle(place: Pick<Place, 'admin'>): string | undefined {
  const admin = place.admin?.trim();
  return admin ? admin : undefined;
}

/** Keep pre-migration offline snapshots readable for the exact same coordinates. */
export function legacyHongKongSnapshotKey(key: string): string | undefined {
  const parts: unknown = JSON.parse(key);
  if (!Array.isArray(parts) || parts[0] !== 'screen' || parts[1] !== 'hongkong') return undefined;
  return JSON.stringify([parts[0], 'hk', ...parts.slice(2)]);
}

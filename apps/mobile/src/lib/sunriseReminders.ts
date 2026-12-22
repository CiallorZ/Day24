import { sunriseAt } from '@day24/core';
import type { Place } from '@day24/contract';

const DAY_MS = 24 * 60 * 60 * 1000;

export function upcomingSunrises(now: Date, place: Pick<Place, 'lat' | 'lon'>, count = 14): Date[] {
  const dates: Date[] = [];
  for (let offset = 0; offset < count + 2 && dates.length < count; offset += 1) {
    const sunrise = sunriseAt(new Date(now.getTime() + offset * DAY_MS), place.lat, place.lon);
    if (sunrise && sunrise.getTime() > now.getTime()) dates.push(sunrise);
  }
  return dates;
}

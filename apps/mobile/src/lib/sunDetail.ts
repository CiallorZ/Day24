import { sunTimes, type SunResult } from '@day24/core';
import type { ScreenBundle } from '@day24/contract';

export type SunPhase = 'beforeSunrise' | 'daylight' | 'afterSunset';

export type SunDetail = {
  phase: SunPhase;
  eyebrow: string;
  statement: string;
  note: string;
  remainMinutes: number;
};

const clockMinutes = (now: Date, timezone: string) => {
  const parts = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: timezone }).format(now).split(':').map(Number);
  return (parts[0] ?? 0) * 60 + (parts[1] ?? 0);
};

const timeMinutes = (clock: string) => {
  const [hour = 0, minute = 0] = clock.split(':').map(Number);
  return hour * 60 + minute;
};

const nextDay = (now: Date) => new Date(now.getTime() + 24 * 60 * 60 * 1000);

export function sunDetail(now: Date, data: ScreenBundle): SunDetail | null {
  if (data.sun.polar !== 'none') return null;
  const current = clockMinutes(now, data.place.tz);
  const sunrise = timeMinutes(data.sun.sunrise);
  const sunset = timeMinutes(data.sun.sunset);
  const daylightNote = `昼长 ${Math.floor(data.sun.dayLengthMinutes / 60)}h ${String(data.sun.dayLengthMinutes % 60).padStart(2, '0')}m`;

  if (current < sunrise) {
    return {
      phase: 'beforeSunrise', eyebrow: '还未日出 · 距离今日日出', statement: `今天 ${data.sun.sunrise} 日出`,
      note: `今天 ${data.sun.sunset} 日落 · ${daylightNote}`, remainMinutes: sunrise - current,
    };
  }
  if (current >= sunset) {
    const tomorrow: SunResult = sunTimes(nextDay(now), data.place.lat, data.place.lon, data.place.tz);
    return {
      phase: 'afterSunset', eyebrow: '今天已日落 · 距离明日日出', statement: `明日 ${tomorrow.sunrise} 日出`,
      note: daylightNote, remainMinutes: 24 * 60 - current + timeMinutes(tomorrow.sunrise),
    };
  }
  return {
    phase: 'daylight', eyebrow: '剩余日照 · 今天', statement: `${data.sun.sunset} 日落`,
    note: daylightNote, remainMinutes: sunset - current,
  };
}

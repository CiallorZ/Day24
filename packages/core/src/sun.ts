/**
 * 太阳位置与时刻 —— NOAAA / Meeus 简化算法，纯函数、无依赖、可离线。
 * 精度：日出日落 ±60s（远超产品需要）；用于「剩余日照」「太阳路径」「黄金/蓝调时刻」。
 *
 * 所有时间以 UTC 计算，输出时按 IANA 时区格式化（不用设备时区，见 docs/05 §6）。
 */
import { clamp, deg, rad } from './num.js';

const ZENITH = 90.833; // 含大气折射与太阳视半径
const MINUTE = 60_000;

export type PolarState = 'none' | 'midnightSun' | 'polarNight';

export type SunResult = {
  sunrise: string;
  solarNoon: string;
  sunset: string;
  goldenHour: string;   // 太阳高度降到 +6° 的时刻（拍照的暖光开始）
  blueHour: string;     // 太阳高度降到 -4° 的时刻
  dayLengthMinutes: number;
  polar: PolarState;
  /** 当时太阳高度角（度），负值为地平线下 */
  altitude: number;
  /** 方位角（度，正北 0，顺时针） */
  azimuth: number;
  /** 日内进度 0..1（用于太阳路径弧的 now 点） */
  progress: number;
};

const dayOfYear = (d: Date) =>
  Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 0)) / 86_400_000);

/** 太阳赤纬（度）与均时差（分钟） */
function declinationAndEot(d: Date): { dec: number; eot: number } {
  const n = dayOfYear(d);
  const g = (357.529 + 0.98560028 * n) % 360;   // 平近点角
  const q = (280.459 + 0.98564736 * n) % 360;   // 平黄经
  const L = (q + 1.915 * Math.sin(rad(g)) + 0.02 * Math.sin(rad(2 * g))) % 360;
  const e = 23.439 - 0.00000036 * n;
  const dec = deg(Math.asin(Math.sin(rad(e)) * Math.sin(rad(L))));
  const ra = deg(Math.atan2(Math.cos(rad(e)) * Math.sin(rad(L)), Math.cos(rad(L)))) / 15;
  let eot = q / 15 - ra;
  if (eot > 12) eot -= 24;
  if (eot < -12) eot += 24;
  return { dec, eot };
}

/** 给定太阳高度角目标，求 UTC 时刻；不可达则返回 null（极昼/极夜） */
function timeAtAltitude(date: Date, lat: number, lon: number, altitude: number, rising: boolean): Date | null {
  const { dec, eot } = declinationAndEot(date);
  const cosH =
    (Math.sin(rad(altitude)) - Math.sin(rad(lat)) * Math.sin(rad(dec))) / (Math.cos(rad(lat)) * Math.cos(rad(dec)));
  if (cosH > 1 || cosH < -1) return null;
  const H = deg(Math.acos(clamp(cosH, -1, 1))); // 0..180
  const solarNoonMin = 720 - 4 * lon - eot;     // 当日 UTC 分钟
  const offset = (H / 15) * 60;                 // 分钟
  const minutes = rising ? solarNoonMin - offset : solarNoonMin + offset;
  const base = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return new Date(base + Math.round(minutes) * MINUTE);
}

const fmt = (d: Date, tz: string): string =>
  new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz }).format(d);

/** 太阳高度角与方位角 */
export function solarPosition(at: Date, lat: number, lon: number): { altitude: number; azimuth: number } {
  const { dec, eot } = declinationAndEot(at);
  const utcMinutes = at.getUTCHours() * 60 + at.getUTCMinutes() + at.getUTCSeconds() / 60;
  const tst = (utcMinutes + eot + 4 * lon + 1440) % 1440; // 真太阳时（分钟）
  const H = tst / 4 - 180;                                 // 时角（度）
  const sinAlt = Math.sin(rad(lat)) * Math.sin(rad(dec)) + Math.cos(rad(lat)) * Math.cos(rad(dec)) * Math.cos(rad(H));
  const altitude = deg(Math.asin(clamp(sinAlt, -1, 1)));
  const cosAz =
    (Math.sin(rad(dec)) - Math.sin(rad(altitude)) * Math.sin(rad(lat))) / (Math.cos(rad(altitude)) * Math.cos(rad(lat)));
  let azimuth = deg(Math.acos(clamp(cosAz, -1, 1)));
  if (H > 0) azimuth = 360 - azimuth;
  return { altitude, azimuth };
}

export function sunTimes(at: Date, lat: number, lon: number, tz: string): SunResult {
  const sunriseDate = timeAtAltitude(at, lat, lon, -(ZENITH - 90), true);
  const sunsetDate = timeAtAltitude(at, lat, lon, -(ZENITH - 90), false);
  const goldenDate = timeAtAltitude(at, lat, lon, 6, false);
  const blueDate = timeAtAltitude(at, lat, lon, -4, false);

  const { dec, eot } = declinationAndEot(at);
  const solarNoonUtc = new Date(
    Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()) + Math.round((720 - 4 * lon - eot) * MINUTE)
  );

  // 没有日出日落时，用「当地正午太阳在不在天上」判定极昼/极夜 —— 这是唯一不会在南北半球判反的做法
  const polar: PolarState =
    sunriseDate && sunsetDate
      ? 'none'
      : solarPosition(solarNoonUtc, lat, lon).altitude > 0
        ? 'midnightSun'
        : 'polarNight';

  const fallback = (d: Date | null, alt: number) => d ?? solarNoonUtc;
  const dayLength =
    sunriseDate && sunsetDate
      ? Math.round((sunsetDate.getTime() - sunriseDate.getTime()) / MINUTE)
      : polar === 'midnightSun'
        ? 1440
        : 0;

  const pos = solarPosition(at, lat, lon);
  const sunriseMs = sunriseDate?.getTime() ?? NaN;
  const sunsetMs = sunsetDate?.getTime() ?? NaN;
  const progress = Number.isFinite(sunriseMs)
    ? clamp((at.getTime() - sunriseMs) / (sunsetMs - sunriseMs), 0, 1)
    : polar === 'midnightSun' ? 0.5 : 0;

  return {
    sunrise: fmt(fallback(sunriseDate, 0), tz),
    solarNoon: fmt(solarNoonUtc, tz),
    sunset: fmt(fallback(sunsetDate, 0), tz),
    goldenHour: fmt(fallback(goldenDate, 6), tz),
    blueHour: fmt(fallback(blueDate, -4), tz),
    dayLengthMinutes: dayLength,
    polar,
    altitude: Math.round(pos.altitude * 10) / 10,
    azimuth: Math.round(pos.azimuth),
    progress,
  };
}

/** 日出的绝对时刻，供系统通知等需要时间戳的功能使用。 */
export function sunriseAt(at: Date, lat: number, lon: number): Date | null {
  return timeAtAltitude(at, lat, lon, -(ZENITH - 90), true);
}

/** 剩余日照（分钟）：日落后返回 0 */
export function daylightLeft(at: Date, lat: number, lon: number): number {
  const t = sunTimes(at, lat, lon, 'UTC');
  const [sh, sm] = t.sunset.split(':').map(Number) as [number, number];
  const [nh, nm] = fmt(at, 'UTC').split(':').map(Number) as [number, number];
  return Math.max(0, sh * 60 + sm - (nh * 60 + nm));
}

/** 8 方位中文，供风向使用 */
export const COMPASS_ZH = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'] as const;
export function compassZh(degree: number): string {
  const i = Math.round((((degree % 360) + 360) % 360) / 45) % 8;
  return COMPASS_ZH[i]!;
}

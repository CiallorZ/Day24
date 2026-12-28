/**
 * 格式化：所有「人看到的东西」都从这里出。
 * 温度 / 风 / 能见度换算已在 BFF 按 bundle.units 完成；降水字段契约固定为毫米（mm），
 * 只在下列两个展示函数里把 mm 格式化成用户选择的 mm 或 inch，保证内部阈值与显示精度互不污染。
 */
import type { Units } from '@day24/contract';

const PAD = (n: number) => (n < 10 ? `0${n}` : String(n));

/** 降水强度显示：入参固定 mm/h，imperial 显示 in/h 并保留 2 位小数，避免小雨变成 0.0。 */
export function formatPrecipRate(mmPerHour: number, units: Units): string {
  if (units === 'metric') return `${mmPerHour.toFixed(1)} mm/h`;
  const inch = mmPerHour / 25.4;
  if (mmPerHour > 0 && inch < 0.01) return '<0.01 in/h';
  return `${inch.toFixed(2)} in/h`;
}

/** 小时降水量显示：入参固定 mm，imperial 显示 in 并保留 2 位小数（0.5 mm → 0.02 in，不再被 1 位小数抹成 0）。 */
export function formatPrecipAmount(mm: number, units: Units): string {
  if (units === 'metric') return `${mm === 0 ? '0' : mm.toFixed(1)} mm`;
  const inch = mm / 25.4;
  if (mm === 0) return '0 in';
  return inch < 0.01 ? '<0.01 in' : `${inch.toFixed(2)} in`;
}

/** 「30°」——大数字里数字与单位分开渲染，这里给的是无障碍与列表用的一体化文本 */
export const formatTemp = (v: number, units: Units) =>
  `${Math.round(v)}°${units === 'imperial' ? 'F' : ''}`;

export const formatTempValue = (v: number) => String(Math.round(v));

export const formatWind = (v: number, units: Units) =>
  `${Math.round(v)} ${units === 'imperial' ? 'mph' : 'km/h'}`;

export const formatVisibility = (v: number, units: Units) =>
  `${v < 10 ? v.toFixed(1) : Math.round(v)} ${units === 'imperial' ? 'mi' : 'km'}`;

/** 0..1 → 「78%」 */
export const formatPercent = (ratio: number) => `${Math.round(ratio * 100)}%`;

/** 分钟 → Figure 的两对数字（剩余日照 9h 23m） */
export function splitDuration(minutes: number): { h: string; m: string } {
  const total = Math.max(0, Math.round(minutes));
  return { h: String(Math.floor(total / 60)), m: PAD(total % 60) };
}

export const formatDuration = (minutes: number) => {
  const { h, m } = splitDuration(minutes);
  return `${h}h ${m}m`;
};

function chineseClock(hour: number, minuteText: string): string {
  const normalized = ((Math.trunc(hour) % 24) + 24) % 24;
  const minute = minuteText.padStart(2, '0');
  if (normalized === 0) return `午夜12:${minute}`;
  const period = normalized < 6 ? '凌晨' : normalized < 9 ? '早上' : normalized < 12 ? '上午' : normalized === 12 ? '中午' : normalized < 18 ? '下午' : '晚上';
  return `${period}${normalized % 12 || 12}:${minute}`;
}

/** 地点本地 HH:mm → 24 小时制或中文 12 小时制 */
export function formatLocalClock(clock: string, hour12 = false): string {
  if (!hour12) return clock;
  const match = /^(\d{1,2}):(\d{2})$/.exec(clock.trim());
  if (!match) return clock;
  return chineseClock(Number(match[1]), match[2]!);
}

/** ISO → 地点本地「14:00」；12 小时制时用中文时段，避免出现 AM/PM */
export function formatClock(iso: string | Date, tz: string, hour12 = false): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  const clock = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: tz,
  }).format(d);
  if (!hour12) return clock;

  const [hourText = '0', minuteText = '00'] = clock.split(':');
  const hour = Number(hourText);
  if (!Number.isFinite(hour)) return clock;
  return chineseClock(hour, minuteText);
}

export function formatDateTime(iso: string, tz: string, hour12 = false): string {
  const date = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: tz }).format(new Date(iso));
  return `${date} ${formatClock(iso, tz, hour12)}`;
}

/** 「14:02 更新」 */
export const formatUpdatedAt = (iso: string, tz: string, hour12 = false) =>
  `${formatClock(iso, tz, hour12)} 更新`;

export type DataFreshness = {
  ageMinutes: number;
  stale: boolean;
  severe: boolean;
  label: string;
};

export function dataFreshness(iso: string, now: Date, tz: string, hour12 = false): DataFreshness {
  const timestamp = Date.parse(iso);
  if (!Number.isFinite(timestamp)) return { ageMinutes: 0, stale: true, severe: false, label: '数据时间未知 · 可能已过期' };
  const ageMinutes = Math.max(0, (now.getTime() - timestamp) / 60_000);
  const clock = formatClock(iso, tz, hour12);
  const stale = ageMinutes > 60;
  return {
    ageMinutes: Math.floor(ageMinutes),
    stale,
    severe: ageMinutes > 180,
    label: stale ? `数据 ${clock} · 可能已过期` : `${clock} 更新`,
  };
}

/** 本地日期 → 今天/明天/周几 */
export function localDay(now: Date, tz: string) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  return ['year', 'month', 'day'].map(type => parts.find(p => p.type === type)?.value).join('-');
}

export function forecastDayName(date: string, now: Date, tz: string) {
  const today = localDay(now, tz);
  if (date === today) return '今天';
  if (Date.parse(date) - Date.parse(today) === 86_400_000) return '明天';
  return '周' + ('日一二三四五六'[new Date(date).getUTCDay()] ?? '—');
}

/** 「东南风 3 级」 */
export const formatWindFull = (compass: string, scale: number) => `${compass}风 ${scale} 级`;

/** 请求标尺与返回标尺不一致时，用克制的一句说明，不把美标读数当成国标。 */
export function aqiScaleCaption(requested: 'cn' | 'us', returned: 'cn' | 'us'): string {
  if (requested === returned) return returned === 'cn' ? '国标' : '美标';
  if (requested === 'cn' && returned === 'us') return '暂用美标';
  return '暂用国标';
}

/** 空气质量等级 → 一句人话（不引入颜色，规范要求用文字表达轻重） */
export function aqiAdvice(aqi: number): string {
  if (aqi <= 50) return '空气很干净，适合开窗透透气，也可以放心安排户外活动。';
  if (aqi <= 100) return '空气还不错，正常出门没问题，敏感人群长时间运动时留意一下。';
  if (aqi <= 150) return '空气有点浑，敏感人群少在户外久留，出门戴好口罩更稳妥。';
  if (aqi <= 200) return '空气比较差，出门把口罩戴好，回家记得洗手洗脸。';
  if (aqi <= 300) return '空气很差，尽量留在室内，关好门窗，别做剧烈运动。';
  return '空气非常差，避免外出，关好门窗，必要时打开空气净化器。';
}

export const uvAdvice = (uv: number) =>
  uv <= 2 ? '紫外线弱' : uv <= 5 ? '中等' : uv <= 7 ? '较强，注意防晒' : uv <= 10 ? '很强，避开正午' : '极强，尽量别晒';

/** 太阳高度角 → 「现在 41° 高」 */
export const formatAltitude = (deg: number) => `${Math.round(deg)}°`;

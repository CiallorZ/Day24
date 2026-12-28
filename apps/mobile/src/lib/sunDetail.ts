import type { ScreenBundle } from '@day24/contract';
import { formatLocalClock } from './format';

export type SunPhase = 'beforeSunrise' | 'daylight' | 'afterSunset';

export type SunDetail = {
  phase: SunPhase;
  eyebrow: string;
  statement: string;
  note: string;
  remainMinutes: number;
};

const minute = 60_000;
const day = 1440 * minute;

function validClock(clock?: string): clock is string {
  return !!clock && /^([01]\d|2[0-3]):[0-5]\d$/.test(clock);
}

type SolarCard = {
  title: string;
  label: string;
  progress?: number;
  sunrise?: string;
  sunset?: string;
  night?: boolean;
  phase?: SunPhase;
  remaining?: number;
};

/** 用地点日历匹配预报。按目标时刻的时差反算，跨夏令时也按实际经过的分钟倒计时。 */
export function solarReading({ sun, place, days, updatedAt }: Pick<ScreenBundle, 'sun' | 'place' | 'days' | 'updatedAt'>,
  now: Date, hour12: boolean): SolarCard {
  const missing = { title: '日出日落', label: '暂缺' };
  if (!sun || !Number.isFinite(now.getTime())) return missing;
  const format = new Intl.DateTimeFormat('en-GB', {
    timeZone: place.tz, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  const wallTime = (time: number) => {
    const parts = Object.fromEntries(format.formatToParts(time).map(p => [p.type, Number(p.value)]));
    return Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour!, parts.minute!);
  };
  const instant = now.getTime();
  const local = wallTime(instant);
  const midnight = Math.floor(local / day) * day;
  const offset = local - Math.floor(instant / minute) * minute;
  const timeAt = (clock: string, date = midnight) => {
    const target = date + (Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3))) * minute;
    const guess = target - offset;
    return guess + (target - wallTime(guess));
  };
  const forecast = (date: number) => {
    const key = new Date(date).toISOString().slice(0, 10);
    return days.find(item => item.date === key);
  };
  const updated = Date.parse(updatedAt);
  const staleDay = Number.isFinite(updated) && Math.floor(wallTime(updated) / day) !== midnight / day;
  if (!staleDay && sun.polar === 'midnightSun') return { title: '日出日落', label: '极昼', night: false };
  if (!staleDay && sun.polar === 'polarNight') return { title: '日出日落', label: '极夜', night: true };
  const today = staleDay ? forecast(midnight) : sun;
  const { sunrise, sunset } = today ?? {};
  if (!validClock(sunrise) || !validClock(sunset) || sunrise === sunset) return missing;

  let rise = timeAt(sunrise);
  let set = timeAt(sunset);
  // 高纬度地区的日落可能在当地午夜后。
  if (set < rise) {
    if (instant < set) rise = timeAt(sunrise, midnight - day);
    else if (instant >= rise) set = timeAt(sunset, midnight + day);
  }
  const clocks = { sunrise: formatLocalClock(sunrise, hour12), sunset: formatLocalClock(sunset, hour12) };
  const light = instant >= rise && instant < set;
  let next = light ? set : rise;
  const afterSunset = instant >= rise && !light;
  if (afterSunset) {
    const tomorrow = forecast(midnight + day);
    if (!validClock(tomorrow?.sunrise) || tomorrow.sunrise === tomorrow.sunset) {
      return { ...clocks, title: '日出日落', label: '已日落', night: true };
    }
    next = timeAt(tomorrow.sunrise, midnight + day);
    clocks.sunrise = formatLocalClock(tomorrow.sunrise, hour12);
    clocks.sunset = validClock(tomorrow.sunset) ? formatLocalClock(tomorrow.sunset, hour12) : '暂缺';
  }
  const remaining = Math.floor((next - instant) / minute);
  const title = light ? '距日落' : afterSunset ? '距明早日出' : '距日出';
  const hours = Math.floor(remaining / 60);
  const minutes = remaining % 60;
  const label = remaining === 0 ? '不足 1 分钟'
    : (hours ? hours + '小时' : '') + (minutes ? minutes + '分' : '');
  return { ...clocks, title, label, night: !light, remaining,
    phase: light ? 'daylight' : afterSunset ? 'afterSunset' : 'beforeSunrise',
    progress: light ? (instant - rise) / (set - rise) : undefined };
}

export function sunDetail(now: Date, data: ScreenBundle, hour12 = false): SunDetail | null {
  const { phase, remaining, sunrise, sunset } = solarReading(data, now, hour12);
  if (!phase || remaining === undefined) return null;
  const daylightNote = `昼长 ${Math.floor(data.sun.dayLengthMinutes / 60)}h ${String(data.sun.dayLengthMinutes % 60).padStart(2, '0')}m`;

  if (phase === 'beforeSunrise') {
    return {
      phase, eyebrow: '还未日出 · 距离今日日出', statement: '今天 ' + sunrise + ' 日出',
      note: '今天 ' + sunset + ' 日落 · ' + daylightNote, remainMinutes: remaining,
    };
  }
  if (phase === 'afterSunset') {
    return {
      phase, eyebrow: '今天已日落 · 距离明日日出', statement: '明日 ' + sunrise + ' 日出',
      note: daylightNote, remainMinutes: remaining,
    };
  }
  return {
    phase, eyebrow: '剩余日照 · 今天', statement: sunset + ' 日落',
    note: daylightNote, remainMinutes: remaining,
  };
}

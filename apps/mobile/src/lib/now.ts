/**
 * 全应用唯一的「现在」。天气 UI 的一切（大数字、现在刻度、剩余日照、太阳高度）都依赖它。
 * 不要在组件里直接 Date.now() —— 60 秒后界面就会骗人（docs/02 §3）。
 */
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

export function useNow(intervalMs = 30_000): Date {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    // 对齐系统半分钟边界，进入前台或系统调时后重新计算，避免页内时钟慢一拍。
    let id: ReturnType<typeof setTimeout>;
    const tick = () => {
      const current = new Date();
      setNow(current);
      id = setTimeout(tick, intervalMs - current.getTime() % intervalMs);
    };
    id = setTimeout(tick, intervalMs - Date.now() % intervalMs);
    const sub = AppState.addEventListener('change', (s) => {
      clearTimeout(id);
      if (s === 'active') tick();
    });
    return () => {
      clearTimeout(id);
      sub.remove();
    };
  }, [intervalMs]);

  return now;
}

/** 「现在」在图上的位置：0..1（用于曲线 now 点、太阳弧） */
export function progressOfDay(now: Date, sunrise: string, sunset: string, tz: string): number {
  const minutes = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    return (h ?? 0) * 60 + (m ?? 0);
  };
  const nowStr = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz }).format(now);
  const cur = minutes(nowStr);
  const a = minutes(sunrise);
  const b = minutes(sunset);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return 0.5;
  return Math.min(1, Math.max(0, (cur - a) / (b - a)));
}

/** 逐时数组里「现在」的下标（可含小数，用于插值） */
export function nowIndexAt(hours: readonly { at: string }[], now: Date): number {
  if (hours.length === 0) return 0;
  const t = now.getTime();
  for (let i = 0; i < hours.length - 1; i++) {
    const a = new Date(hours[i]!.at).getTime();
    const b = new Date(hours[i + 1]!.at).getTime();
    if (t >= a && t < b) return i + (t - a) / (b - a || 1);
  }
  return t < new Date(hours[0]!.at).getTime() ? 0 : hours.length - 1;
}

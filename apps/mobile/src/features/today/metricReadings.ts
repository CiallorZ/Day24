import type { ScreenBundle } from '@day24/contract';
import { clamp, compassZh } from '@day24/core';
import { formatPercent, formatTemp, formatWind } from '../../lib/format';
import { uvGuidance } from '../../lib/insights';

const available = (value?: number): value is number => Number.isFinite(value);

export function metricReadings({ current, units }: Pick<ScreenBundle, 'current' | 'units'>) {
  const { uvIndex, humidity, feelsLike, wind, pressure } = current;
  const uv = available(uvIndex) && uvIndex >= 0 && uvIndex <= 15 ? Math.round(uvIndex) : undefined;
  const humid = available(humidity) && humidity >= 0 && humidity <= 1 ? humidity : undefined;
  // 读数已经由服务端换算。刻度端点和建议分界使用同一套物理区间。
  const [low, cold, cool, warm, hot, high] = units === 'imperial'
    ? [-4, 41, 59, 78.8, 89.6, 104] as const
    : [-20, 5, 15, 26, 32, 40] as const;
  const speed = available(wind?.speed) && wind.speed >= 0 ? wind.speed : undefined;
  const calm = speed === 0 || wind?.scale === 0;
  const bearing = !calm && available(wind?.degree) && wind.degree >= 0 && wind.degree < 360
    ? wind.degree : undefined;
  return {
    uv: uv === undefined ? null : {
      text: String(uv), fraction: uv / 15,
      note: uv === 0 ? '较弱，无需防晒' : uv < 3 ? '较弱，适宜户外'
        : uvGuidance(uv).level + (uv < 8 ? '，注意防晒' : '，尽量避晒'),
    },
    humidity: humid === undefined ? null : {
      text: formatPercent(humid), fraction: humid,
      note: humid < 0.3 ? '干燥，注意补水' : humid > 0.7 ? '潮湿，注意通风' : '舒适，体感宜人',
    },
    feels: !available(feelsLike) ? null : {
      text: formatTemp(feelsLike, units), fraction: clamp((feelsLike - low) / (high - low), 0, 1),
      low: formatTemp(low, units), high: formatTemp(high, units),
      note: feelsLike < cold ? '寒冷，注意保暖' : feelsLike < cool ? '微凉，防风保暖'
        : feelsLike < warm ? '温和，轻便穿着' : feelsLike < hot ? '偏热，注意补水' : '炎热，注意防暑',
    },
    wind: {
      bearing,
      direction: calm ? '静风' : bearing === undefined ? '风向暂缺' : compassZh(bearing) + '风',
      scale: available(wind?.scale) && wind.scale >= 0 ? wind.scale + ' 级' : undefined,
      speed: speed === undefined ? '风速暂缺' : formatWind(speed, units),
    },
    // 仪表以标准海平面气压为中点。越界只限制指针，保留实际读数。
    pressure: !available(pressure) || pressure <= 0 ? null : {
      text: String(Math.round(pressure)),
      fraction: clamp(0.5 + (pressure - 1013.25) / 100, 0, 1),
    },
  };
}

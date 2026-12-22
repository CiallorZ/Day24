/**
 * 本地 mock —— 零密钥也能把整个 App 跑起来（M0/M1 的开发与视觉回归都靠它）。
 * 数据不是随机噪音：按纬度、日期、时刻生成一条形状合理的日曲线，
 * 这样「现在的点」「剩余日照」「夜间图标」这些逻辑都能被真实地验证。
 */
import { ScreenBundle, WeatherText, type Place, type WeatherCode } from '@day24/contract';
import { compassZh, sunTimes } from '@day24/core';
import type { ScreenRequest, WeatherProvider } from './types';
import { searchPlaces } from '../../../../bff/src/catalog.js';

/** 稳定伪随机：同一天同一城市得到同一条曲线 */
function seeded(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const CONDITIONS: WeatherCode[] = ['clear', 'partlyCloudy', 'cloudy', 'rain', 'thunder', 'overcast'];

function buildFor(place: Place, at: Date, hours: number, days: number, preview?: WeatherCode, ageMinutes = 0): ScreenBundle {
  const sun = sunTimes(at, place.lat, place.lon, place.tz);
  const rand = seeded(Math.round(place.lat * 1000) + Math.round(place.lon * 1000) + at.getUTCDate());
  const base = (preview === 'snow' ? -5 : ['snow', 'heavySnow'].includes(preview ?? '') ? -5 : preview === 'sleet' ? 0 : 26) + rand() * 4; // 日均温
  const amplitude = 3 + rand() * 2;       // 日较差的一半

  const hourOfDay = (d: Date) => Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: place.tz }).format(d));
  const tempAt = (h: number) => base + amplitude * Math.sin(((h - 9) / 24) * Math.PI * 2);

  const conditionAt = (h: number): WeatherCode => {
    if (h < 6 || h > 19) return 'clearNight';
    if (h >= 15 && h <= 18) return rand() > 0.5 ? 'thunder' : 'rain';
    return CONDITIONS[Math.floor(rand() * 3)] ?? 'partlyCloudy';
  };

  const startHour = hourOfDay(at);
  const nowTemp = tempAt(startHour);

  const start = new Date(Math.floor(at.getTime() / 3600_000) * 3600_000);
  const buildHour = (t: Date) => {
    const h = hourOfDay(t);
    const condition = preview ?? conditionAt(h);
    const wet = ['rain', 'heavyRain', 'thunder', 'drizzle', 'snow', 'heavySnow', 'sleet'].includes(condition);
    return {
      at: t.toISOString(),
      condition,
      temperature: tempAt(h),
      feelsLike: tempAt(h) + 2.5,
      pop: wet ? 0.55 + rand() * 0.35 : rand() * 0.2,
      precipMm: wet ? rand() * 4 : 0,
      windSpeed: 8 + rand() * 10,
      uvIndex: h >= 8 && h <= 17 ? Math.round(3 + rand() * 7) : 0,
    };
  };
  const hourPoints = Array.from({ length: hours }, (_, i) => buildHour(new Date(start.getTime() + i * 3600_000)));
  const dayStart = start.getTime() - hourOfDay(start) * 3600_000;
  const todayHours = Array.from({ length: 24 }, (_, i) => {
    const time = dayStart + i * 3600_000;
    return hourPoints.find((point) => Date.parse(point.at) === time) ?? buildHour(new Date(time));
  });

  const dayPoints = Array.from({ length: days }, (_, i) => {
    const t = new Date(at.getTime() + i * 86400_000);
    const s = sunTimes(t, place.lat, place.lon, place.tz);
    const condition = i === 0 && preview ? preview : CONDITIONS[Math.floor(rand() * CONDITIONS.length)] ?? 'partlyCloudy';
    const mid = base + (rand() - 0.5) * 2;
    return {
      date: new Intl.DateTimeFormat('en-CA', { timeZone: place.tz }).format(t),
      condition,
      text: WeatherText[condition],
      min: i === 0 ? Math.min(...todayHours.map((h) => h.temperature)) : mid - amplitude,
      max: i === 0 ? Math.max(...todayHours.map((h) => h.temperature)) : mid + amplitude,
      pop: rand() * 0.8,
      precipMm: rand() * 12,
      uvIndexMax: Math.round(4 + rand() * 7),
      sunrise: s.sunrise,
      sunset: s.sunset,
    };
  });

  const localClock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: place.tz }).format(at);
  const isNight = localClock < sun.sunrise || localClock >= sun.sunset;
  const sampledCondition = hourPoints[0]?.condition ?? conditionAt(startHour);
  const nowCondition = preview ?? (isNight && (sampledCondition === 'clear' || sampledCondition === 'partlyCloudy') ? 'clearNight' : sampledCondition);
  const windDegree = Math.round(rand() * 359);
  const aqi = Math.round(28 + rand() * 40);

  return ScreenBundle.parse({
    place: { name: place.name, tz: place.tz, lat: place.lat, lon: place.lon },
    units: 'metric',
    current: {
      observedAt: at.toISOString(),
      condition: nowCondition,
      text: WeatherText[nowCondition],
      temperature: nowTemp,
      feelsLike: nowTemp + 2.5,
      humidity: 0.72 + rand() * 0.12,
      dewPoint: nowTemp - 4,
      pressure: 1006 + rand() * 6,
      visibility: 12 + rand() * 10,
      uvIndex: Math.round(4 + rand() * 5),
      cloudCover: rand(),
      wind: {
        speed: (nowCondition === 'windy' ? 39 : 10) + rand() * 8,
        gust: (nowCondition === 'windy' ? 52 : 18) + rand() * 8,
        scale: nowCondition === 'windy' ? 6 : 3,
        degree: windDegree,
        compass: compassZh(windDegree),
      },
      precip: {
        mmPerHour: hourPoints[0]?.precipMm ?? 0,
        type: ['snow','heavySnow'].includes(nowCondition) ? 'snow' : nowCondition === 'sleet' ? 'mixed' : ['rain', 'heavyRain', 'thunder', 'drizzle'].includes(nowCondition) ? 'rain' : 'none',
      },
    },
    hours: hourPoints,
    todayHours,
    days: dayPoints,
    air: {
      at: at.toISOString(),
      aqi,
      scale: 'cn',
      category: aqi <= 50 ? '优' : '良',
      primary: 'PM2.5',
      pollutants: [
        { key: 'pm2_5', value: 18, unit: 'µg/m³' },
        { key: 'pm10', value: 32, unit: 'µg/m³' },
        { key: 'o3', value: 46, unit: 'µg/m³' },
        { key: 'no2', value: 21, unit: 'µg/m³' },
        { key: 'so2', value: 6, unit: 'µg/m³' },
        { key: 'co', value: 0.8, unit: 'mg/m³' },
      ],
    },
    alerts: preview === 'thunder' ? [{
      id: 'preview-thunder',
      title: '雷阵雨黄色预警示例',
      level: 'yellow',
      type: '雷阵雨',
      issuedAt: at.toISOString(),
      expiresAt: new Date(at.getTime() + 2 * 3600_000).toISOString(),
      source: '本地示例发布台站',
      description: '预计未来两小时局地有雷阵雨，并可能伴有短时大风。请减少户外活动，避开积水与高空坠物。本条为界面验收示例，不是实际气象预警。',
    }, {
      id: 'preview-wind',
      title: '大风蓝色预警示例',
      level: 'blue',
      type: '大风',
      issuedAt: new Date(at.getTime() - 30 * 60_000).toISOString(),
      expiresAt: new Date(at.getTime() + 4 * 3600_000).toISOString(),
      source: '本地示例发布台站',
      description: '预计局地有短时大风，请固定室外物品并注意高空坠物。本条为界面验收示例，不是实际气象预警。',
    }] : [],
    sun: {
      sunrise: sun.sunrise,
      solarNoon: sun.solarNoon,
      sunset: sun.sunset,
      goldenHour: sun.goldenHour,
      blueHour: sun.blueHour,
      dayLengthMinutes: sun.dayLengthMinutes,
      polar: sun.polar,
    },
    updatedAt: new Date(at.getTime() - ageMinutes * 60_000).toISOString(),
    attribution: { text: preview ? '本地示例数据 · 天气动效预览' : '本地示例数据', url: '' },
  });
}

export const mockProvider: WeatherProvider = {
  id: 'mock',
  async getScreen({ place, hours, days, mockWeather, mockAgeMinutes }: ScreenRequest) {
    // 故意慢一点：让骨架结构、骨架屏与入场动画都能被看到
    await new Promise((r) => setTimeout(r, 160));
    return buildFor(place, new Date(), hours, days, mockWeather, mockAgeMinutes);
  },
  async search(query: string) {
    return searchPlaces(query);
  },
};

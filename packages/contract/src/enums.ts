import { z } from 'zod';

/**
 * 我们自己的天气现象枚举（16 个有效状态与 unknown）。
 * 上游有 100+ 个 code，全部映射到这里 —— 图标与文案只认这份枚举，
 * 这样换数据源时视觉不会跑偏（见 docs/05 §5）。
 */
export const WeatherCode = z.enum([
  'clear',        // 晴
  'clearNight',   // 晴（夜）
  'partlyCloudy', // 少云
  'cloudy',       // 多云 / 阴
  'overcast',     // 阴
  'fog',          // 雾 / 霾
  'drizzle',      // 毛毛雨
  'rain',         // 雨
  'thunder',      // 雷阵雨
  'snow',         // 雪
  'sleet',        // 雨夹雪 / 冻雨
  'windy',        // 大风 / 沙尘
  'unknown',
  'haze',
  'dust',
  'heavyRain',
  'heavySnow',
]);
export type WeatherCode = z.infer<typeof WeatherCode>;

export const PrecipType = z.enum(['none', 'rain', 'snow', 'ice', 'mixed', 'unknown']);
export type PrecipType = z.infer<typeof PrecipType>;

/** 单位制：只影响 BFF 输出的数值，客户端不做换算（单一真源） */
export const Units = z.enum(['metric', 'imperial']);
export type Units = z.infer<typeof Units>;

/** 空气质量标准：中国 HJ 633-2012 或美国 EPA */
export const AqiScale = z.enum(['cn', 'us']);
export type AqiScale = z.infer<typeof AqiScale>;

export const AlertLevel = z.enum(['blue', 'yellow', 'orange', 'red', 'unknown']);
export type AlertLevel = z.infer<typeof AlertLevel>;

export const AlertLevelLabel: Record<AlertLevel, string> = {
  blue: '蓝色预警',
  yellow: '黄色预警',
  orange: '橙色预警',
  red: '红色预警',
  unknown: '预警',
};

/** 天气现象的中文名（UI 只用这一份，不再散落文案） */
export const WeatherText: Record<WeatherCode, string> = {
  clear: '晴',
  clearNight: '晴',
  partlyCloudy: '少云',
  cloudy: '多云',
  overcast: '阴',
  fog: '雾',
  drizzle: '小雨',
  rain: '雨',
  thunder: '雷阵雨',
  snow: '雪',
  sleet: '雨夹雪',
  windy: '大风',
  unknown: '—',
  haze: '霾',
  dust: '沙尘',
  heavyRain: '强降雨',
  heavySnow: '强降雪',
};

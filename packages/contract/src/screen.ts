import { z } from 'zod';
import { AlertLevel, AqiScale, PrecipType, Units, WeatherCode } from './enums.js';

/** 0.01° 精度：约 1.1 km，够用且降低可识别性（docs/05 §7） */
const Lat = z.number().min(-90).max(90);
const Lon = z.number().min(-180).max(180);

export const Place = z.object({
  id: z.string(),                       // 稳定 id：`${lat.toFixed(2)},${lon.toFixed(2)}`
  name: z.string(),
  admin: z.string().optional(),
  lat: Lat,
  lon: Lon,
  tz: z.string(),                       // IANA，例如 Asia/Singapore
});
export type Place = z.infer<typeof Place>;

export const MAX_FORECAST_DAYS = 14;

/** App → BFF 的唯一查询参数 */
export const ScreenQuery = z.object({
  // 来自 URLSearchParams，一律是字符串 —— 这里 coerce，BFF 才能直接 parse(Object.fromEntries(...))
  lat: z.coerce.number().min(-90).max(90),
  lon: z.coerce.number().min(-180).max(180),
  tz: z.string(),
  hours: z.coerce.number().int().min(1).max(48).default(24),
  days: z.coerce.number().int().min(1).max(MAX_FORECAST_DAYS).default(7),
  units: Units.default('metric'),
  aqiScale: AqiScale.default('cn'),
  lang: z.enum(['zh', 'en']).default('zh'),
});
export type ScreenQuery = z.infer<typeof ScreenQuery>;

/**
 * 约定：温度 / 风 / 能见度的**单位由 bundle.units 决定**（metric: ℃ / km/h / km；imperial: ℉ / mph / mi）。
 * 唯一例外是降水量：mmPerHour（mm/h 速率）、precipMm（小时 mm 或日累计 mm）与 minutely.precipitation（mm/h）
 * **永远以毫米存储，与 bundle.units 无关**——字段名即单位，避免英制下 0.1 in 舍入抹掉小雨。
 * 换算只在 BFF 做一次；客户端展示降水量时用 formatPrecipRate / formatPrecipAmount 格式化为 mm 或 inch，
 * 不在客户端对降水字段做业务阈值换算以外的加工。
 */
const Temperature = z.number();

export const CurrentWeather = z.object({
  observedAt: z.string(),
  condition: WeatherCode,
  text: z.string(),
  temperature: Temperature,
  feelsLike: Temperature,
  humidity: z.number().min(0).max(1).optional(),
  dewPoint: Temperature.optional(),
  pressure: z.number().optional(),       // hPa；缺测时不以 0 代替
  visibility: z.number().optional(),      // km（imperial 时为 mi）
  uvIndex: z.number().min(0).max(15).optional(),
  cloudCover: z.number().min(0).max(1).optional(),
  wind: z.object({
    speed: z.number(),                   // 单位随 bundle.units：km/h | mph
    gust: z.number().optional(),
    scale: z.number(),                   // 蒲福风级
    degree: z.number().min(0).max(359),
    compass: z.string(),                 // 中文八方位：北/东北/东…
  }),
  precip: z.object({
    mmPerHour: z.number().optional(),  // 固定 mm/h，不随 bundle.units 变化
    type: PrecipType,
  }),
});
export type CurrentWeather = z.infer<typeof CurrentWeather>;

export const HourPoint = z.object({
  at: z.string(),
  condition: WeatherCode,
  temperature: Temperature,
  feelsLike: Temperature,
  pop: z.number().min(0).max(1).optional(), // 确定性预报不提供概率时保留缺测
  precipMm: z.number().optional(),         // 固定 mm（每小时降水量），不随 bundle.units 变化
  windSpeed: z.number(),
  windDirection: z.number().min(0).max(359).optional(),
  uvIndex: z.number().min(0).max(15).optional(),
  humidity: z.number().min(0).max(1).optional(),
  cloudCover: z.number().min(0).max(1).optional(),
  visibility: z.number().optional(),
  pressure: z.number().optional(),
  aqi: z.number().optional(),
});
export type HourPoint = z.infer<typeof HourPoint>;

export const DayPoint = z.object({
  date: z.string(),                      // YYYY-MM-DD（地点本地日）
  condition: WeatherCode,
  text: z.string(),
  min: Temperature,
  max: Temperature,
  pop: z.number().min(0).max(1).optional(),
  precipMm: z.number().optional(),         // 固定 mm（日累计降水量），不随 bundle.units 变化
  uvIndexMax: z.number().min(0).max(15).optional(),
  sunrise: z.string(),
  sunset: z.string(),
  humidity: z.number().min(0).max(1).optional(),
  cloudCover: z.number().min(0).max(1).optional(),
  visibility: z.number().optional(),
  windSpeed: z.number().optional(),
  windGust: z.number().optional(),
  windDirection: z.number().min(0).max(359).optional(),
  aqi: z.number().optional(),
  aqiMax: z.number().optional(),
});
export type DayPoint = z.infer<typeof DayPoint>;

export const AirQuality = z.object({
  at: z.string(),
  aqi: z.number().int(),
  scale: AqiScale,
  category: z.string(),                  // 优 / 良 / 轻度污染…
  primary: z.string().nullable(),        // 首要污染物
  pollutants: z.array(
    z.object({ key: z.enum(['pm2_5', 'pm10', 'o3', 'no2', 'so2', 'co']), value: z.number(), unit: z.string() })
  ),
});
export type AirQuality = z.infer<typeof AirQuality>;

export const Alert = z.object({
  id: z.string(),
  title: z.string(),
  level: AlertLevel,
  type: z.string(),                      // 台风 / 暴雨 / 高温…
  issuedAt: z.string(),
  expiresAt: z.string().nullable(),
  source: z.string().optional(),
  description: z.string(),
});
export type Alert = z.infer<typeof Alert>;

/** 本地算法也算一份，BFF 只做交叉校验；客户端以本地为准（docs/05 §6） */
export const SunTimes = z.object({
  sunrise: z.string(),                   // HH:mm（地点本地时）
  solarNoon: z.string(),
  sunset: z.string(),
  goldenHour: z.string(),
  blueHour: z.string(),
  dayLengthMinutes: z.number().int(),
  polar: z.enum(['none', 'midnightSun', 'polarNight']),
});
export type SunTimes = z.infer<typeof SunTimes>;

export const Attribution = z.object({
  text: z.string(),                      // 数据来源署名必须与数据共同显示
  url: z.string(),
});

export const Precision = z.object({
  grade: z.enum(['street', 'district', 'grid']),
  sigmaC: z.number().min(0).max(3),
  elevationM: z.number().optional(),
  corrected: z.boolean(),
});
export type Precision = z.infer<typeof Precision>;

export const LifeIndex = z.object({
  key: z.enum(['ultraviolet', 'comfort', 'dressing', 'carWashing', 'coldRisk']),
  title: z.string(),
  index: z.string(),
  description: z.string(),
});
export type LifeIndex = z.infer<typeof LifeIndex>;

export const WeatherInsights = z.object({
  summary: z.string().optional(),
  hourlySummary: z.string().optional(),
  lifeIndices: z.array(LifeIndex).max(5),
  airTrend: z.array(z.object({ at: z.string(), aqi: z.number() })).max(48),
  minutely: z.object({
    description: z.string().optional(),
    precipitation: z.array(z.number()).max(120),
    probability: z.array(z.number().min(0).max(1)).max(4),
    accumulation: z.array(z.number()).max(2),
    stepMinutes: z.number().int().min(1).max(60).optional(),
    source: z.enum(['caiyun', 'qweather', 'open-meteo']).optional(),
  }).optional(),
  coverage: z.object({
    hourlyCount: z.number().int(),
    dailyCount: z.number().int(),
    minutelyAvailable: z.boolean(),
    alertsAvailable: z.boolean(),
  }),
  sources: z.array(z.object({
    id: z.enum(['caiyun', 'open-meteo', 'cams', 'qweather', 'met-norway', 'nws']),
    name: z.string(),
    url: z.string().url(),
    status: z.enum(['used', 'fallback', 'unavailable']),
    detail: z.string().optional(),
    reason: z.enum(['out-of-coverage', 'not-configured', 'request-failed', 'partial']).optional(),
  })).max(6).optional(),
  fusion: z.object({
    confidence: z.enum(['high', 'medium', 'review', 'single-source', 'fallback']),
    temperatureSpreadC: z.number().min(0).nullable(),
    sourceCount: z.number().int().min(0).optional(),
    rejectedCount: z.number().int().min(0).optional(),
    temperatureObservation: z.object({
      source: z.enum(['metar', 'nws']),
      distanceKm: z.number().min(0).max(35),
      observedAt: z.string().datetime({ offset: true }),
    }).optional(),
    agreement: z.enum(['consistent', 'mixed', 'divergent']).optional(),
  }).optional(),
});
export type WeatherInsights = z.infer<typeof WeatherInsights>;

/** 一屏一次拿齐：UI 只读这一个对象 */
export const ScreenBundle = z.object({
  place: Place.pick({ name: true, tz: true, lat: true, lon: true }),
  units: Units,
  current: CurrentWeather,
  hours: z.array(HourPoint).max(48),
  todayHours: z.array(HourPoint).max(25).optional(),
  days: z.array(DayPoint).max(MAX_FORECAST_DAYS),
  air: AirQuality.nullable(),
  alerts: z.array(Alert),
  sun: SunTimes,
  precision: Precision.optional(),
  insights: WeatherInsights.optional(),
  updatedAt: z.string(),
  attribution: Attribution,
});
export type ScreenBundle = z.infer<typeof ScreenBundle>;

export const ApiError = z.object({
  code: z.enum(['bad_request', 'upstream_unavailable', 'quota', 'unauthorized', 'internal']),
  message: z.string(),
  requestId: z.string(),
});
export type ApiError = z.infer<typeof ApiError>;

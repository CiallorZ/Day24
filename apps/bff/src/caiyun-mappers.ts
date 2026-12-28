import { WeatherText, type AirQuality, type Alert, type CurrentWeather, type DayPoint, type HourPoint, type LifeIndex, type Units, type WeatherCode, type WeatherInsights } from '@day24/contract';
import { compassZh, windForce } from '@day24/core';
import type { CaiyunResponse, CaiyunValue } from './caiyun.js';
import { withPrimaryPollutant } from './hj633.js';
import { reconcileCurrentWeather } from './weather-semantics.js';

const round = (value: number) => Math.round(value * 10) / 10;
const temperature = (celsius: number, units: Units) => round(units === 'metric' ? celsius : celsius * 1.8 + 32);
const speed = (kmh: number, units: Units) => round(units === 'metric' ? kmh : kmh * 0.621371);
const distance = (km: number, units: Units) => round(units === 'metric' ? km : km * 0.621371);
/** 降水量固定保留毫米：彩云上游本身就是 mm，不随显示单位折算成 inch。 */
const amount = (mm: number) => round(mm);
const clamp = (value: number, max = 1) => Math.max(0, Math.min(max, value));
const direction = (degrees: number) => ((Math.round(degrees) % 360) + 360) % 360;

export function caiyunWeatherCode(skycon: string): WeatherCode {
  const codes: Record<string, WeatherCode> = {
    CLEAR_DAY: 'clear', CLEAR_NIGHT: 'clearNight',
    PARTLY_CLOUDY_DAY: 'partlyCloudy', PARTLY_CLOUDY_NIGHT: 'partlyCloudy', CLOUDY: 'overcast',
    LIGHT_HAZE: 'haze', MODERATE_HAZE: 'haze', HEAVY_HAZE: 'haze', FOG: 'fog',
    LIGHT_RAIN: 'drizzle', MODERATE_RAIN: 'rain', HEAVY_RAIN: 'heavyRain', STORM_RAIN: 'heavyRain',
    LIGHT_SNOW: 'snow', MODERATE_SNOW: 'snow', HEAVY_SNOW: 'heavySnow', STORM_SNOW: 'heavySnow',
    DUST: 'dust', SAND: 'dust', WIND: 'windy',
  };
  return codes[skycon] ?? 'unknown';
}

export function mapCaiyunCurrent(dto: CaiyunResponse['result']['realtime'], units: Units, observedAt: string): CurrentWeather {
  const condition = caiyunWeatherCode(dto.skycon);
  return reconcileCurrentWeather({
    observedAt, condition, text: WeatherText[condition],
    temperature: temperature(dto.temperature, units), feelsLike: temperature(dto.apparent_temperature, units),
    humidity: Math.round(clamp(dto.humidity) * 1000) / 1000, dewPoint: temperature(dto.temperature - (100 - dto.humidity * 100) / 5, units),
    pressure: round(dto.pressure / 100), visibility: distance(dto.visibility, units),
    cloudCover: Math.round(clamp(dto.cloudrate) * 1000) / 1000,
    wind: { speed: speed(dto.wind.speed, units), scale: windForce(dto.wind.speed), degree: direction(dto.wind.direction), compass: compassZh(dto.wind.direction) },
    precip: { mmPerHour: amount(dto.precipitation.local.intensity), type: 'none' },
  }, units);
}

export function mapCaiyunAir(dto: CaiyunResponse['result']['realtime']['air_quality'], scale: 'cn' | 'us', at: string): AirQuality | null {
  if (!dto) return null;
  const standard = scale === 'cn' ? 'chn' : 'usa';
  const category = dto.description[standard];
  const pollutantValues = [dto.pm25, dto.pm10, dto.o3, dto.no2, dto.so2, dto.co];
  if (category.includes('缺数据') || (!category && dto.aqi[standard] === 0 && pollutantValues.every((value) => value === 0))) return null;
  return withPrimaryPollutant({
    at, aqi: Math.round(dto.aqi[standard]), scale, category, primary: null,
    pollutants: [
      { key: 'pm2_5' as const, value: dto.pm25 }, { key: 'pm10' as const, value: dto.pm10 },
      { key: 'o3' as const, value: dto.o3 }, { key: 'no2' as const, value: dto.no2 },
      { key: 'so2' as const, value: dto.so2 }, { key: 'co' as const, value: dto.co },
    ].map((item) => ({ ...item, unit: item.key === 'co' ? 'mg/m³' : 'µg/m³' })),
  });
}

const at = (value: { datetime?: string; date?: string }) => value.datetime ?? value.date ?? '';

export function mapCaiyunHours(dto: CaiyunResponse['result']['hourly'], units: Units, scale: 'cn' | 'us'): HourPoint[] {
  const aqi = dto.air_quality?.aqi ?? [];
  return dto.temperature.map((value, index) => {
    const condition = caiyunWeatherCode(dto.skycon[index]?.value ?? '');
    const rain = dto.precipitation[index];
    return {
      at: at(value), condition, temperature: temperature(value.value, units),
      feelsLike: temperature(dto.apparent_temperature[index]?.value ?? value.value, units),
      pop: rain?.probability === undefined ? undefined : Math.round(clamp(rain.probability / 100) * 1000) / 1000, precipMm: rain?.value === undefined ? undefined : amount(rain.value),
      windSpeed: speed(dto.wind[index]?.speed ?? 0, units), windDirection: dto.wind[index] ? direction(dto.wind[index].direction) : undefined,
      // Shortwave radiation is not a UV index. Leave UVI absent.
      humidity: dto.humidity[index]?.value === undefined ? undefined : Math.round(clamp(dto.humidity[index]!.value) * 1000) / 1000, cloudCover: dto.cloudrate[index]?.value === undefined ? undefined : Math.round(clamp(dto.cloudrate[index]!.value) * 1000) / 1000,
      visibility: dto.visibility[index]?.value === undefined ? undefined : distance(dto.visibility[index]!.value, units), pressure: dto.pressure[index]?.value === undefined ? undefined : round(dto.pressure[index]!.value / 100),
      aqi: aqi[index]?.value[scale === 'cn' ? 'chn' : 'usa'],
    };
  });
}

export function mapCaiyunDays(dto: CaiyunResponse['result']['daily'], units: Units, scale: 'cn' | 'us'): DayPoint[] {
  const standard = scale === 'cn' ? 'chn' : 'usa';
  // 套餐及字段覆盖期可能不同，按日期取同一天的值，避免缺一项后整列错位。
  const byDate = <T extends { date: string }>(values?: T[]) =>
    new Map((values ?? []).map((item) => [item.date.slice(0, 10), item]));
  const daySky = byDate(dto.skycon_08h_20h);
  const sky = byDate(dto.skycon);
  const astronomy = byDate(dto.astro);
  const rain = byDate(dto.precipitation);
  const moisture = byDate(dto.humidity);
  const clouds = byDate(dto.cloudrate);
  const distances = byDate(dto.visibility);
  const winds = byDate(dto.wind);
  const air = byDate(dto.air_quality?.aqi);
  return dto.temperature.flatMap((value) => {
    if (!Number.isFinite(value.min) || !Number.isFinite(value.max) || value.min > value.max) return [];
    const date = value.date.slice(0, 10);
    const condition = caiyunWeatherCode(daySky.get(date)?.value ?? sky.get(date)?.value ?? '');
    const astro = astronomy.get(date);
    const precip = rain.get(date);
    const humidity = moisture.get(date)?.avg;
    const cloudCover = clouds.get(date)?.avg;
    const visibility = distances.get(date)?.avg;
    const wind = winds.get(date);
    const aqi = air.get(date);
    return [{
      date, condition, text: WeatherText[condition],
      min: temperature(value.min, units), max: temperature(value.max, units),
      pop: precip?.probability == null ? undefined : Math.round(clamp(precip.probability / 100) * 1000) / 1000,
      precipMm: precip?.avg == null ? undefined : amount(precip.avg * 24),
      sunrise: astro?.sunrise?.time ?? '--:--', sunset: astro?.sunset?.time ?? '--:--',
      humidity: humidity == null ? undefined : Math.round(clamp(humidity) * 1000) / 1000,
      cloudCover: cloudCover == null ? undefined : Math.round(clamp(cloudCover) * 1000) / 1000,
      visibility: visibility == null ? undefined : distance(visibility, units),
      windSpeed: wind?.avg?.speed == null ? undefined : speed(wind.avg.speed, units),
      windGust: wind?.max?.speed == null ? undefined : speed(wind.max.speed, units),
      windDirection: wind?.avg?.direction == null ? undefined : direction(wind.avg.direction),
      aqi: aqi?.avg?.[standard] ?? undefined, aqiMax: aqi?.max?.[standard] ?? undefined,
    }];
  });
}

export function caiyunInsights(dto: CaiyunResponse['result'], scale: 'cn' | 'us'): WeatherInsights {
  const labels: Record<LifeIndex['key'], string> = { ultraviolet: '紫外线', comfort: '体感舒适度', dressing: '穿衣建议', carWashing: '洗车建议', coldRisk: '感冒风险' };
  const lifeIndices = Object.entries(labels).flatMap(([key, title]) => {
    const item = dto.daily.life_index?.[key]?.[0];
    return item ? [{ key: key as LifeIndex['key'], title, index: item.index, description: item.desc }] : [];
  });
  const minutely = dto.minutely;
  return {
    summary: dto.forecast_keypoint, hourlySummary: dto.hourly.description, lifeIndices,
    airTrend: mapCaiyunAir(dto.realtime.air_quality, scale, '') ? (dto.hourly.air_quality?.aqi ?? []).map((item) => ({ at: item.datetime, aqi: item.value[scale === 'cn' ? 'chn' : 'usa'] })) : [],
    minutely: minutely ? {
      description: minutely.description,
      precipitation: minutely.precipitation_2h.slice(0, 120),
      probability: minutely.probability?.slice(0, 4) ?? [],
      accumulation: minutely.accumulation?.slice(0, 2) ?? [],
      stepMinutes: 1,
      source: 'caiyun',
    } : undefined,
    coverage: {
      hourlyCount: dto.hourly.temperature.length,
      dailyCount: dto.daily.temperature.length,
      minutelyAvailable: Boolean(minutely),
      // 覆盖能力与“当前是否有生效预警”是两件事：没有预警不代表上游不支持预警。
      alertsAvailable: true,
    },
  };
}

export function mapCaiyunAlerts(dto: CaiyunResponse['result']['alert'], serverTime: number): Alert[] {
  const records = dto?.content ?? (Array.isArray(dto) ? dto : []);
  return records.flatMap((record, index) => {
    const title = String(record.title ?? '');
    if (!title) return [];
    const color = String(record.code ?? '').slice(-2);
    const level = color === '01' ? 'blue' : color === '02' ? 'yellow' : color === '03' ? 'orange' : color === '04' ? 'red' : 'unknown';
    const types: Record<string, string> = { '01': '台风', '02': '暴雨', '03': '暴雪', '04': '寒潮', '05': '大风', '06': '沙尘暴', '07': '高温', '08': '干旱', '09': '雷电', '10': '冰雹', '11': '霜冻', '12': '大雾', '13': '霾', '14': '道路结冰', '15': '森林火险', '16': '雷雨大风', '17': '沙尘趋势', '18': '沙尘' };
    return [{
      id: String(record.alertId ?? record.id ?? `caiyun-${index}`), title, level: level as Alert['level'],
      type: types[String(record.code ?? '').slice(0, 2)] ?? '', issuedAt: new Date(Number(record.pubtimestamp ?? serverTime) * 1000).toISOString(),
      expiresAt: null,
      source: record.source ? String(record.source) : undefined,
      description: String(record.description ?? ''),
    }];
  });
}

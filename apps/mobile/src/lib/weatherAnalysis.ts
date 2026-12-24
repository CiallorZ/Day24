import type { ScreenBundle } from '@day24/contract';
import { lifeAdvice } from './lifeAdvice';

export type AnalysisSection = {
  title: string;
  body: string;
};

export type WeatherAnalysis = {
  location: string;
  timestamp: string;
  headline: string;
  sections: AnalysisSection[];
  advice: string;
  brand: string;
  slogan: string;
};

function comfortLine(data: ScreenBundle): string {
  const delta = data.current.feelsLike - data.current.temperature;
  if (Math.abs(delta) < 2) return `体感与气温接近，现在 ${Math.round(data.current.temperature)}°。`;
  return delta < 0
    ? `体感 ${Math.round(data.current.feelsLike)}°，比气温低一些。`
    : `体感 ${Math.round(data.current.feelsLike)}°，比气温略高。`;
}

function rainOutlook(data: ScreenBundle): string {
  const minutely = data.insights?.minutely;
  if (minutely?.description) return minutely.description.replace(/[。．.]+$/, '') + '。';
  const peak = data.hours.reduce<(typeof data.hours)[number] | undefined>(
    (best, hour) => (hour.pop !== undefined && (!best || hour.pop > (best.pop ?? -1)) ? hour : best),
    undefined,
  );
  if (peak?.pop !== undefined && peak.pop >= 0.3) return `未来时段降水概率最高约 ${Math.round(peak.pop * 100)}%。`;
  if ((data.current.precip.mmPerHour ?? 0) >= 0.2) return '此刻有降水，出门记得带伞。';
  return '短时雨势平稳，暂不必特意带伞。';
}

function dressingAdvice(data: ScreenBundle): string {
  const dressing = data.insights?.lifeIndices.find((item) => item.key === 'dressing');
  if (dressing) return lifeAdvice(dressing);
  const feels = data.current.feelsLike;
  if (feels <= 8) return '天气偏冷，外套比平时更必要。';
  if (feels >= 28) return '体感偏热，轻便透气更舒服。';
  return '按日常穿着即可，早晚可备一件薄外套。';
}

export function buildWeatherAnalysis(data: ScreenBundle, updatedLabel: string): WeatherAnalysis {
  const today = data.days[0];
  const range = today ? `${Math.round(today.min)}°–${Math.round(today.max)}°` : `${Math.round(data.current.temperature)}°`;
  const wind = `${data.current.wind.compass}风 ${data.current.wind.scale} 级`;
  const humidity = data.current.humidity === undefined ? '湿度暂缺' : `湿度 ${Math.round(data.current.humidity * 100)}%`;
  const air = data.air ? `空气 ${data.air.aqi} ${data.air.category}` : '空气数据暂缺';

  return {
    location: data.place.name,
    timestamp: updatedLabel,
    headline: `${data.current.text} · ${Math.round(data.current.temperature)}°`,
    sections: [
      { title: '气温', body: `今日 ${range}。${comfortLine(data)}` },
      { title: '降水', body: rainOutlook(data) },
      { title: '风与空气', body: `${wind} · ${humidity} · ${air}。` },
    ],
    advice: dressingAdvice(data),
    brand: '廿四时',
    slogan: '天气预报，不必热闹。',
  };
}

export type SmartInsight = {
  id: 'temperature' | 'rain' | 'reminder';
  eyebrow: '今日气温' | '明日有雨' | '明日可能降水' | '明日暂无降水' | '降水趋势' | '天气提醒';
  title: string;
  detail: string;
  score: number;
  action: 'hourly' | 'air' | 'alert';
};

export type InsightInput = {
  now: Date;
  timezone: string;
  minTemp: number;
  maxTemp: number;
  nextDayPop?: number;
  nextDayMin?: number;
  nextDayMax?: number;
  nextDayText?: string;
  peakPop?: number;
  peakLabel?: string;
  aqi?: number;
  uvIndex?: number;
  alertTitle?: string;
};

const localHour = (now: Date, timezone: string) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', hour12: false }).format(now));

export function buildSmartInsights(input: InsightInput): SmartInsight[] {
  const hour = localHour(input.now, input.timezone);
  const temperature: SmartInsight = {
    id: 'temperature', eyebrow: '今日气温',
    title: `${Math.round(input.minTemp)}° – ${Math.round(input.maxTemp)}°`,
    detail: input.maxTemp - input.minTemp >= 8 ? '昼夜温差较大，适时增减衣物' : '点击查看逐小时温度变化',
    score: 35 + Math.min(12, Math.abs(input.maxTemp - input.minTemp)), action: 'hourly',
  };
  const peakPop = input.peakPop ?? 0;
  const hasProbability = input.nextDayPop !== undefined || input.peakPop !== undefined;
  const rainTitle = peakPop >= 0.5 && input.peakLabel ? `${input.peakLabel} 降水概率较高` : hasProbability ? `明日${input.nextDayText ?? '天气'} ${Math.round((input.nextDayPop ?? 0) * 100)}% 降水概率` : '降水概率暂缺';
  const rainEyebrow = !hasProbability ? '降水趋势'
    : input.nextDayPop !== undefined
      ? input.nextDayPop >= 0.5 ? '明日有雨' : input.nextDayPop > 0 ? '明日可能降水' : '明日暂无降水'
      : peakPop >= 0.5 ? '明日有雨' : peakPop > 0 ? '明日可能降水' : '明日暂无降水';
  const rain: SmartInsight = {
    id: 'rain', eyebrow: rainEyebrow, title: rainTitle,
    detail: input.nextDayMin !== undefined && input.nextDayMax !== undefined ? `${Math.round(input.nextDayMin)}° – ${Math.round(input.nextDayMax)}° · 提前安排出行` : '查看逐时降水，合理安排出行',
    score: Math.max(input.nextDayPop ?? 0, peakPop) >= 0.5 ? 68 + Math.max(input.nextDayPop ?? 0, peakPop) * 15 + (hour >= 18 || hour < 8 ? 8 : 0) : hasProbability ? 28 : 20,
    action: 'hourly',
  };
  const reminder: SmartInsight = input.alertTitle ? {
    id: 'reminder', eyebrow: '天气提醒', title: input.alertTitle, detail: '查看预警详情与发布来源', score: 100, action: 'alert',
  } : (input.aqi ?? 0) >= 100 ? {
    id: 'reminder', eyebrow: '天气提醒', title: `空气指数 ${input.aqi}，减少长时间户外剧烈运动`, detail: '查看空气质量与污染物详情', score: 82, action: 'air',
  } : (input.uvIndex ?? 0) >= 5 && hour >= 9 && hour <= 16 ? {
    id: 'reminder', eyebrow: '天气提醒', title: `紫外线指数 ${Math.round(input.uvIndex ?? 0)}，外出注意防护`, detail: '午后光照较强，适当遮阳补水', score: 62 + (input.uvIndex ?? 0) * 2, action: 'hourly',
  } : {
    id: 'reminder', eyebrow: '天气提醒', title: '当前没有需要立即处理的提醒', detail: '预警、空气和紫外线变化会优先显示', score: 24, action: 'air',
  };
  return [temperature, rain, reminder].sort((a, b) => b.score - a.score);
}

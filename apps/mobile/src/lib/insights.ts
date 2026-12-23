export type SmartInsight = {
  id: 'temperature' | 'rain' | 'commute' | 'reminder';
  eyebrow: '今日气温' | '明日有雨' | '明日可能降水' | '明日暂无降水' | '降水趋势' | '上班前' | '下班前' | '天气提醒';
  title: string;
  detail: string;
  score: number;
  action: 'hourly' | 'air' | 'alert' | 'uv';
};

type UpcomingHour = { at: string; pop?: number; temperature: number; uvIndex?: number };

export type InsightInput = {
  now: Date;
  timezone: string;
  minTemp: number;
  maxTemp: number;
  feelsLike?: number;
  /** 从现在起的逐时预报，通勤建议只看未来 6 小时 */
  upcoming?: ReadonlyArray<UpcomingHour>;
  humidity?: number;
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

const SIX_HOURS = 6 * 60 * 60_000;

/** 去掉要点里与首页重复的信息和冗余措辞，超长时截断，保证一行放得下。 */
function tidySummary(text: string | undefined, placeName?: string, conditionText?: string) {
  if (!text) return undefined;
  const stripPrefix = (value: string, prefix?: string) => prefix && value.startsWith(prefix)
    ? value.slice(prefix.length).replace(/^[，,]\s*/, '')
    : value;
  const withoutPlace = stripPrefix(text.trim().replace(/[。．.]\s*$/, ''), placeName);
  const trimmed = stripPrefix(withoutPlace, conditionText)
    .replace(/^今天/, '')
    .replace(/^(清晨|早上|上午|中午|下午|傍晚|晚间|晚上|夜间)(?=\d{1,2}点)/, '')
    .replace(/(\d{1,2})点钟后/g, '$1点后')
    .replace(/[，,]其后.*$/, '')
    .trim();
  if (!trimmed) return undefined;
  return trimmed.length > 18 ? `${trimmed.slice(0, 17)}…` : trimmed;
}

/**
 * 温度下方的一句话：只讲此刻最值得知道的一件事。
 * 降水 → 气温起伏 → 数据源要点，缺测时不说“暂缺”，退回体感描述。
 */
export function buildHeroLine(input: {
  now: Date; timezone: string; feelsLike: number; temperature: number;
  minTemp: number; maxTemp: number; summary?: string;
  placeName?: string; conditionText?: string;
  upcoming?: ReadonlyArray<{ at: string; pop?: number }>;
}): { text: string; detail?: string } {
  const window = (input.upcoming ?? []).filter((hour) => {
    const delta = new Date(hour.at).getTime() - input.now.getTime();
    return delta >= -30 * 60_000 && delta <= SIX_HOURS;
  });
  const clock = (iso: string) => new Intl.DateTimeFormat('en-GB', { timeZone: input.timezone, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));

  if (window.length && window.every((hour) => hour.pop !== undefined)) {
    const peak = window.reduce((highest, hour) => (hour.pop ?? 0) > (highest.pop ?? 0) ? hour : highest);
    const pop = peak.pop ?? 0;
    if (pop >= 0.5) return { text: `未来 6 小时有降水`, detail: `${clock(peak.at)} 前后概率 ${Math.round(pop * 100)}%` };
  }

  const spread = input.maxTemp - input.minTemp;
  if (spread >= 8) return { text: '今天昼夜温差大' };

  const summary = tidySummary(input.summary, input.placeName, input.conditionText);
  if (summary) return { text: summary };

  const feelsDelta = input.feelsLike - input.temperature;
  if (Math.abs(feelsDelta) >= 3) return { text: feelsDelta < 0 ? '体感比实际更冷' : '体感比实际更热', detail: `体感 ${Math.round(input.feelsLike)}°` };
  return { text: '天气平稳' };
}

/** 紫外线分档沿用世界卫生组织的五档，指数缺测时不按 0 处理。 */
export function uvGuidance(uv: number) {
  if (uv < 3) return { level: '低', advice: '紫外线较弱，日常外出一般无需特别防护。' };
  if (uv < 6) return { level: '中等', advice: '外出建议涂抹 SPF 15+ 防晒霜，长时间在户外时戴帽子或用遮阳伞。' };
  if (uv < 8) return { level: '高', advice: '出门前 15 分钟涂抹 SPF 30+ 防晒霜，戴帽子或用遮阳伞，尽量避开正午前后的强光。' };
  if (uv < 11) return { level: '很强', advice: '尽量避免 10–16 点长时间户外活动，使用 SPF 30+ 防晒霜、遮阳帽和太阳镜。' };
  return { level: '极高', advice: '避免午间外出，必须外出时做好全套防护，并每两小时补涂一次防晒霜。' };
}

/** 上班时段的防晒依据是白天会达到的紫外线，取未来 6 小时内的最高值。 */
function upcomingPeakUv(window: ReadonlyArray<UpcomingHour>, fallback?: number) {
  const values = window.map((hour) => hour.uvIndex).filter((value): value is number => value !== undefined);
  return values.length ? Math.max(...values) : fallback;
}

/**
 * 未来 6 小时的降水：返回概率最高的那一小时；
 * 窗口内没有预报或存在缺测时返回 undefined，不把缺测当作不会下雨。
 */
function upcomingRain(window: ReadonlyArray<UpcomingHour>) {
  if (window.length === 0 || window.some((hour) => hour.pop === undefined)) return undefined;
  return window.reduce((highest, hour) => (hour.pop ?? 0) > (highest.pop ?? 0) ? hour : highest);
}

/**
 * 通勤建议：只在上班前（07–10 点）和下班前（16–20 点）出现，
 * 按未来 6 小时的降水、降温、紫外线和湿度决定带伞、添衣、防晒、保湿。
 * 没有数据支持时不生成，预警和空气污染仍由「天气提醒」负责。
 */
function buildCommuteInsight(input: InsightInput, hour: number): SmartInsight | null {
  const morning = hour >= 7 && hour < 10;
  const evening = hour >= 16 && hour < 20;
  if (!morning && !evening) return null;

  const window = (input.upcoming ?? []).filter((hour) => {
    const delta = new Date(hour.at).getTime() - input.now.getTime();
    return delta >= -30 * 60_000 && delta <= SIX_HOURS;
  });
  const items: string[] = [];
  const reasons: string[] = [];

  const rain = upcomingRain(window);
  const rainPop = rain?.pop;
  if (rainPop !== undefined && rainPop >= 0.3) {
    items.push('雨伞');
    reasons.push(`未来 6 小时降水概率 ${Math.round(rainPop * 100)}%`);
  }

  if (morning && input.feelsLike !== undefined && input.maxTemp - input.feelsLike >= 6) {
    items.push('外套');
    reasons.push(`现在体感 ${Math.round(input.feelsLike)}°，午后 ${Math.round(input.maxTemp)}°`);
  }
  const firstTemperature = window[0]?.temperature;
  const lowestTemperature = window.length ? Math.min(...window.map((hour) => hour.temperature)) : undefined;
  if (evening && firstTemperature !== undefined && lowestTemperature !== undefined && firstTemperature - lowestTemperature >= 5) {
    items.push('外套');
    reasons.push(`晚间降至 ${Math.round(lowestTemperature)}°`);
  }

  const uv = morning ? upcomingPeakUv(window, input.uvIndex) : input.uvIndex;
  if (uv !== undefined && uv >= 6) {
    items.push('防晒');
    reasons.push(`紫外线${uvGuidance(uv).level}`);
  }

  if (input.humidity !== undefined && input.humidity < 0.3) {
    items.push('保湿');
    reasons.push('空气干燥');
  }

  if (!items.length) return null;
  return {
    id: 'commute',
    eyebrow: morning ? '上班前' : '下班前',
    title: `出门带上：${items.join('、')}`,
    detail: reasons.join(' · '),
    score: rainPop !== undefined && rainPop >= 0.3 ? 70 + rainPop * 20 : 44,
    action: 'hourly',
  };
}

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
  const commute = buildCommuteInsight(input, hour);
  const reminder: SmartInsight = input.alertTitle ? {
    id: 'reminder', eyebrow: '天气提醒', title: input.alertTitle, detail: '查看预警详情与发布来源', score: 100, action: 'alert',
  } : (input.aqi ?? 0) >= 100 ? {
    id: 'reminder', eyebrow: '天气提醒', title: `空气指数 ${input.aqi}，减少长时间户外剧烈运动`, detail: '查看空气质量与污染物详情', score: 82, action: 'air',
  } : (input.uvIndex ?? 0) >= 5 && hour >= 9 && hour <= 16 ? {
    id: 'reminder', eyebrow: '天气提醒', title: `紫外线指数 ${Math.round(input.uvIndex ?? 0)}，外出注意防护`, detail: '查看防晒与遮阳建议', score: 62 + (input.uvIndex ?? 0) * 2, action: 'uv',
  } : {
    id: 'reminder', eyebrow: '天气提醒', title: '当前没有需要立即处理的提醒', detail: '预警、空气和紫外线变化会优先显示', score: 24, action: 'air',
  };
  return [temperature, rain, commute, reminder]
    .filter((item): item is SmartInsight => item !== null)
    .sort((a, b) => b.score - a.score);
}

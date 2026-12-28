import type { Units } from '@day24/contract';

export type SmartInsight = {
  id: 'commute' | 'rain' | 'temperature' | 'air';
  eyebrow: '上班前' | '下班前' | '出门前' | '傍晚出门' | '带伞提醒' | '明日有雨' | '温差提醒' | '空气';
  title: string;
  detail: string;
  score: number;
  action: 'hourly';
  topics?: Array<'rain' | 'coat' | 'uv' | 'hydrate'>;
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
  uvIndex?: number;
  /** 地点空气质量指数；缺测时不生成空气建议 */
  aqi?: number;
  /** 温度字段单位，默认 metric；温差阈值会先换算回摄氏再比较 */
  units?: Units;
};

const EPSILON = 1e-6;
const deltaC = (value: number, units?: Units) => (units === 'imperial' ? value / 1.8 : value);

const localWeekday = (now: Date, timezone: string) => {
  const label = new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'short' }).format(now);
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(label);
};

const isWeekend = (now: Date, timezone: string) => {
  const day = localWeekday(now, timezone);
  return day === 0 || day === 6;
};

/** AQI ≥ 100 时给一句安静的防护建议；空气尚可时不占位置。 */
export function quietAirSuggestion(aqi: number | undefined): string | null {
  if (aqi === undefined || !Number.isFinite(aqi) || aqi < 100) return null;
  if (aqi < 150) return '空气有点浑，少做长时间户外运动，出门戴好口罩，霾天少开窗。';
  if (aqi < 200) return '空气比较差，出门戴好口罩，减少长时间户外运动，先少开窗。';
  if (aqi < 300) return '空气很差，尽量留在室内，关好门窗，先别做剧烈运动。';
  return '空气非常差，避免外出，关好门窗。';
}

const localHour = (now: Date, timezone: string) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', hour12: false }).format(now));

const SIX_HOURS = 6 * 60 * 60_000;

const TIME_WORD = /(清晨|早上|上午|中午|下午|午后|傍晚|晚间|晚上|夜里|夜间|凌晨|\d{1,2}\s*点)/;
const CHANGE_WORD = /(转|起|止|停|减弱|增强|结束|开始|持续)/;

/**
 * 把上游的长段天气要点压成一句“接下来会发生什么”。
 * 优先保留带时间的变化，去掉与当前现象重复的开头，超长时截断。
 */
export function tidyNarrative(text: string | undefined, placeName?: string, conditionText?: string) {
  if (!text) return undefined;
  const stripPrefix = (value: string, prefix?: string) => prefix && value.startsWith(prefix)
    ? value.slice(prefix.length).replace(/^[，,]\s*/, '')
    : value;
  let value = text.trim().replace(/[。．.]+$/, '');
  value = stripPrefix(value, placeName);
  const clauses = value.split(/[，,]/).map((clause) => clause.trim()).filter((clause) => clause && !clause.startsWith('其后'));
  if (!clauses.length) return undefined;

  let picked = '';
  const timedIndex = clauses.findIndex((clause) => TIME_WORD.test(clause));
  if (timedIndex >= 0) {
    let start = timedIndex;
    while (start > 0) {
      const previous = clauses[start - 1]!;
      if (CHANGE_WORD.test(previous) && previous.length <= 10 && previous !== conditionText) start -= 1;
      else break;
    }
    for (let index = start; index < clauses.length; index += 1) {
      const next = picked ? `${picked}，${clauses[index]}` : clauses[index]!;
      if (picked && next.length > 18) break;
      picked = next;
      if (picked.length >= 12) break;
    }
  } else {
    picked = clauses.filter((clause) => clause !== conditionText).join('，');
  }

  picked = stripPrefix(picked, conditionText)
    .replace(/^(今天|今日)/, '')
    .replace(/^(清晨|早上|上午|中午|下午|傍晚|晚间|晚上|夜间|凌晨)(?=\d{1,2}点)/, '')
    .replace(/(\d{1,2})点钟/g, '$1点')
    .replace(/转至/g, '转')
    .replace(/(未来|近)(\d)/g, '$1 $2')
    .replace(/(\d)(小时|分钟|天)/g, '$1 $2')
    .trim();
  if (!picked) return undefined;
  if (conditionText && (picked === conditionText || picked === `转${conditionText}`)) return undefined;
  const withoutFutureWindow = picked.replace(/^未来\s*\d+\s*(?:小时|天)\s*/, '');
  if (conditionText && withoutFutureWindow === conditionText) return undefined;
  return picked.length > 18 ? `${picked.slice(0, 17)}…` : picked;
}

/**
 * 温度下方的一句话只讲此刻。
 * 未来是否需要带伞、添衣，交给下方关注卡，避免同一屏重复提醒。
 */
export function buildHeroLine(input: {
  feelsLike: number; temperature: number; summary?: string;
  placeName?: string; conditionText?: string;
  windCompass?: string; windScale?: number;
  units?: Units;
}): { text: string; detail: string } {
  const feelsDelta = input.feelsLike - input.temperature;
  const feelsDeltaC = deltaC(feelsDelta, input.units);
  const wind = input.windCompass && input.windScale !== undefined ? `${input.windCompass}风 ${input.windScale} 级` : undefined;
  const detail = wind ? `体感 ${Math.round(input.feelsLike)}° · ${wind}` : `体感 ${Math.round(input.feelsLike)}°`;

  const summary = tidyNarrative(input.summary, input.placeName, input.conditionText);
  if (summary) return { text: summary, detail };
  if (Math.abs(feelsDeltaC) >= 2 - EPSILON) return {
    text: feelsDelta < 0 ? '体感比温度低一些，出门多穿一点' : '体感比温度高一点，穿轻薄些更舒服',
    detail,
  };
  return { text: '天气平稳，按自己的节奏出门就好', detail };
}

/** 紫外线分档沿用世界卫生组织的五档，指数缺测时不按 0 处理。 */
export function uvGuidance(uv: number) {
  if (uv < 3) return { level: '低', advice: '紫外线很弱，可以放心出门；长时间在户外的话，薄薄涂一层防晒就好。' };
  if (uv < 6) return { level: '中等', advice: '紫外线中等，出门前涂 SPF 15+ 防晒，帽子或遮阳伞会更舒服。' };
  if (uv < 8) return { level: '高', advice: '紫外线偏高，出门前 15 分钟涂好 SPF 30+，正午尽量走阴凉处。' };
  if (uv < 11) return { level: '很强', advice: '紫外线很强，10–16 点尽量少在户外久留，防晒霜、帽子和太阳镜都带上。' };
  return { level: '极高', advice: '紫外线极强，能不出门就先别出门；必须外出时做好全套防护，每两小时补涂一次。' };
}

export type UvSource = 'now' | 'todayMax' | 'tomorrowMax';
export type SunPhase = 'beforeSunrise' | 'daylight' | 'afterSunset';

export type UvPlan = {
  value?: number;
  source?: UvSource;
  label: '现在' | '今日最高' | '明日最高';
  stampLabel: '紫外线' | '今日紫外线' | '明日紫外线';
  phase: SunPhase;
  fallback: boolean;
  note?: string;
};

const localMinutes = (now: Date, timezone: string) => {
  const [hour = 0, minute = 0] = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now).split(':').map(Number);
  return hour * 60 + minute;
};

const clockMinutes = (clock?: string) => {
  if (!clock) return undefined;
  const [hour, minute] = clock.split(':').map(Number);
  if (hour === undefined || minute === undefined || !Number.isFinite(hour) || !Number.isFinite(minute)) return undefined;
  return hour * 60 + minute;
};

const uvValue = (value?: number) => value !== undefined && Number.isFinite(value) && value >= 0 ? value : undefined;

/**
 * 紫外线主值与弹层共用同一份规划：
 * 日落后看明日最高；日出前与白天看今日最高。明日缺测时明确回退，不把缺测当 0。
 */
export function buildUvPlan(input: {
  now: Date;
  timezone: string;
  sunrise?: string;
  sunset?: string;
  current?: number;
  todayMax?: number;
  tomorrowMax?: number;
}): UvPlan {
  const nowMinutes = localMinutes(input.now, input.timezone);
  const sunrise = clockMinutes(input.sunrise);
  const sunset = clockMinutes(input.sunset);
  const phase: SunPhase = sunset !== undefined && nowMinutes >= sunset
    ? 'afterSunset'
    : sunrise !== undefined && nowMinutes < sunrise
      ? 'beforeSunrise'
      : 'daylight';
  const current = uvValue(input.current);
  const todayMax = uvValue(input.todayMax);
  const tomorrowMax = uvValue(input.tomorrowMax);

  if (phase === 'afterSunset') {
    if (tomorrowMax !== undefined) {
      return {
        value: tomorrowMax,
        source: 'tomorrowMax',
        label: '明日最高',
        stampLabel: '明日紫外线',
        phase,
        fallback: false,
        note: '太阳已经落山，先按明天的最高值准备。',
      };
    }
    if (todayMax !== undefined) {
      return {
        value: todayMax,
        source: 'todayMax',
        label: '今日最高',
        stampLabel: '今日紫外线',
        phase,
        fallback: true,
        note: '明天的紫外线还没拿到，先按今天的最高值安排。',
      };
    }
    if (current !== undefined) {
      return {
        value: current,
        source: 'now',
        label: '现在',
        stampLabel: '紫外线',
        phase,
        fallback: true,
        note: '明天的紫外线还没拿到，先参考此刻的读数。',
      };
    }
  } else if (todayMax !== undefined) {
    return {
      value: todayMax,
      source: 'todayMax',
      label: '今日最高',
      stampLabel: '今日紫外线',
      phase,
      fallback: false,
      note: phase === 'beforeSunrise' ? '天还没亮，先看今天白天会达到的最高值。' : undefined,
    };
  } else if (current !== undefined) {
    return {
      value: current,
      source: 'now',
      label: '现在',
      stampLabel: '紫外线',
      phase,
      fallback: false,
    };
  }

  return {
    label: '今日最高',
    stampLabel: '紫外线',
    phase,
    fallback: false,
  };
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
 * 没有数据支持时不生成，天气预警仅在右上角通知中心展示。
 */
function buildCommuteInsight(input: InsightInput, hour: number): SmartInsight | null {
  const morning = hour >= 7 && hour < 10;
  const evening = hour >= 16 && hour < 20;
  if (!morning && !evening) return null;
  const weekend = isWeekend(input.now, input.timezone);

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

  if (morning && input.feelsLike !== undefined && deltaC(input.maxTemp - input.feelsLike, input.units) >= 6 - EPSILON) {
    items.push('外套');
    reasons.push(`现在体感 ${Math.round(input.feelsLike)}°，午后 ${Math.round(input.maxTemp)}°`);
  }
  const firstTemperature = window[0]?.temperature;
  const lowestTemperature = window.length ? Math.min(...window.map((hour) => hour.temperature)) : undefined;
  if (evening && firstTemperature !== undefined && lowestTemperature !== undefined && deltaC(firstTemperature - lowestTemperature, input.units) >= 5 - EPSILON) {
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
  const topics: NonNullable<SmartInsight['topics']> = [];
  if (rainPop !== undefined && rainPop >= 0.3) topics.push('rain');
  if (items.includes('外套')) topics.push('coat');
  if (items.includes('防晒')) topics.push('uv');
  if (items.includes('保湿')) topics.push('hydrate');
  return {
    id: 'commute',
    eyebrow: weekend ? (morning ? '出门前' : '傍晚出门') : (morning ? '上班前' : '下班前'),
    title: weekend ? `出门可以带上：${items.join('、')}` : `出门带上：${items.join('、')}`,
    detail: reasons.join(' · '),
    score: rainPop !== undefined && rainPop >= 0.3 ? 70 + rainPop * 20 : 44,
    action: 'hourly',
    topics,
  };
}

export function buildSmartInsights(input: InsightInput): SmartInsight[] {
  const hour = localHour(input.now, input.timezone);
  const commute = buildCommuteInsight(input, hour);
  const topics = new Set(commute?.topics ?? []);
  const items: SmartInsight[] = [];
  if (commute) items.push(commute);

  const air = quietAirSuggestion(input.aqi);
  if (air) {
    items.push({
      id: 'air',
      eyebrow: '空气',
      title: '空气不太清爽，出门缓一缓',
      detail: air,
      score: 76,
      action: 'hourly',
    });
  }

  const window = (input.upcoming ?? []).filter((hour) => {
    const delta = new Date(hour.at).getTime() - input.now.getTime();
    return delta >= -30 * 60_000 && delta <= SIX_HOURS;
  });
  const nextRain = upcomingRain(window);
  const nextRainPop = nextRain?.pop;
  const tomorrowPop = input.nextDayPop;
  const peakPop = input.peakPop;
  const rainSoon = nextRainPop !== undefined && nextRainPop >= 0.3;
  const rainTomorrow = tomorrowPop !== undefined && tomorrowPop >= 0.5;
  const fallbackRainPop = peakPop !== undefined && peakPop >= 0.5;

  if ((rainSoon || rainTomorrow || fallbackRainPop) && !topics.has('rain')) {
    const clock = (iso: string) => new Intl.DateTimeFormat('en-GB', { timeZone: input.timezone, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
    if (rainSoon && nextRain) {
      items.push({
        id: 'rain', eyebrow: '带伞提醒',
        title: '一会儿有雨，伞放在手边',
        detail: `${clock(nextRain.at)} 前后 · 概率 ${Math.round((nextRainPop ?? 0) * 100)}%`,
        score: 80 + (nextRainPop ?? 0) * 10, action: 'hourly',
      });
    } else {
      const pop = rainTomorrow ? tomorrowPop : peakPop;
      const range = input.nextDayMin !== undefined && input.nextDayMax !== undefined
        ? `${Math.round(input.nextDayMin)}°–${Math.round(input.nextDayMax)}°`
        : undefined;
      items.push({
        id: 'rain', eyebrow: '明日有雨',
        title: '明天有雨，今晚把伞放到门口',
        detail: [pop === undefined ? undefined : `降水概率 ${Math.round(pop * 100)}%`, range, input.nextDayText].filter(Boolean).join(' · '),
        score: 58, action: 'hourly',
      });
    }
  }

  if (deltaC(input.maxTemp - input.minTemp, input.units) >= 8 - EPSILON) {
    items.push({
      id: 'temperature', eyebrow: '温差提醒',
      title: '早晚温差大，出门多带一件',
      detail: '今天 ' + Math.round(input.minTemp) + '° 至 ' + Math.round(input.maxTemp) + '°，温差 ' + Math.round(input.maxTemp - input.minTemp) + '°',
      score: 44, action: 'hourly',
    });
  }

  return items.sort((a, b) => b.score - a.score);
}

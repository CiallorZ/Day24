import type { SmartInsight } from '@/lib/insights';
import type { ScreenBundle } from '@day24/contract';
import { formatPercent, formatPrecipAmount, formatPrecipRate, formatTemp, formatVisibility, formatWind, formatWindFull, localDay } from '../../lib/format';
import { rainWindow } from './homeForecast';

export type WeatherDetailKind = 'air' | 'life' | 'facts';
export type WeatherFact = { label: string; value: string };

export function weatherDetailItems(data: ScreenBundle): WeatherDetailKind[] {
  return [
    data.air ? 'air' : null,
    'life',
    'facts',
  ].filter((item): item is WeatherDetailKind => item !== null);
}

/** 风况信息较长，单独占整行；其余读数保持两列网格，避免单位被挤到孤立一行。 */
export function weatherFactDetails(data: ScreenBundle): { wind: WeatherFact; metrics: WeatherFact[] } {
  const wind = {
    label: '风',
    value: `${formatWindFull(data.current.wind.compass, data.current.wind.scale)} · ${formatWind(data.current.wind.speed, data.units)}`,
  };
  const metrics: WeatherFact[] = [
    { label: '相对湿度', value: data.current.humidity === undefined ? '暂缺' : formatPercent(data.current.humidity) },
    { label: '阵风', value: data.current.wind.gust === undefined ? '暂缺' : formatWind(data.current.wind.gust, data.units) },
    { label: '海平面气压', value: data.current.pressure === undefined ? '暂缺' : `${Math.round(data.current.pressure)} hPa` },
    { label: '能见度', value: data.current.visibility === undefined ? '暂缺' : formatVisibility(data.current.visibility, data.units) },
    { label: '云量', value: data.current.cloudCover === undefined ? '暂缺' : formatPercent(data.current.cloudCover) },
    { label: '露点', value: data.current.dewPoint === undefined ? '暂缺' : formatTemp(data.current.dewPoint, data.units) },
  ];
  if (data.current.precip.mmPerHour !== undefined && data.current.precip.mmPerHour > 0) {
    metrics.push({ label: '降水强度', value: data.current.precip.mmPerHour < 0.05 && data.units === 'metric' ? '<0.1 mm/h' : formatPrecipRate(data.current.precip.mmPerHour, data.units) });
  }
  return { wind, metrics };
}

function continuousHours(hours: ScreenBundle['hours'], count: number) {
  return hours.length === count && hours.every((h, i) =>
    i === 0 || Date.parse(h.at) - Date.parse(hours[i - 1]!.at) === 3600_000);
}

export function imminentRain(data: ScreenBundle) {
  return data.insights?.minutely?.precipitation.some(rate => rate >= 0.2) ?? false;
}

/** 雨具、洗车、晾晒和出行共用同一条降水依据，缺小时不推断整段干燥。 */
function lifeRain(data: ScreenBundle, now?: Date) {
  const { current, hours, units } = data;
  const rate = current.precip.mmPerHour;
  if (rate !== undefined && rate > 0) {
    return { wet: true, dry: false, reason: rate < 0.05 ? '当前有微量降水' : `当前降水强度 ${formatPrecipRate(rate, units)}` };
  }
  const wetCondition = (code: typeof current.condition) =>
    ['rain', 'heavyRain', 'drizzle', 'snow', 'heavySnow', 'sleet', 'thunder'].includes(code);
  if (wetCondition(current.condition)) return { wet: true, dry: false, reason: `当前天气为${current.text}` };
  const short = now && data.insights?.minutely ? rainWindow(data, now) : undefined;
  if (short ? short.rates.some(rate => rate > 0) : imminentRain(data)) {
    return { wet: true, dry: false, reason: short?.title ?? '短时预报显示有降水' };
  }
  const next = hours.filter(h => {
    if (!now) return true;
    const delta = Date.parse(h.at) - now.getTime();
    return delta >= 0 && delta <= 6 * 3600_000;
  }).slice(0, 6);
  const pop = Math.max(...next.map(h => h.pop ?? -1));
  const amount = Math.max(...next.map(h => h.precipMm ?? 0));
  if (amount >= 0.2) return { wet: true, dry: false, reason: `未来 6 小时内，每小时降水量最高 ${formatPrecipAmount(amount, units)}` };
  if (pop >= 0.4) return { wet: true, dry: false, reason: `未来 6 小时内，降水概率可达 ${formatPercent(pop)}` };
  if (next.some(h => wetCondition(h.condition))) return { wet: true, dry: false, reason: '未来 6 小时有雨雪或雷暴预报' };
  if (amount > 0) return { wet: false, dry: false, reason: '未来 6 小时可能有微量降水' };
  const complete = continuousHours(next, 6) && next.every(h => h.pop !== undefined);
  return {
    wet: false, dry: complete && pop < 0.2, lowChance: complete && pop > 0 && pop < 0.2,
    reason: complete ? `未来 6 小时内，单小时降水概率最高 ${formatPercent(pop)}` : short?.dry ? short.title : '未来 6 小时的降水预报不完整',
  };
}

export function lifeTiles(data: ScreenBundle, now?: Date) {
  const { current, insights, units } = data;
  const day = now && localDay(now, data.place.tz);
  const today = day ? data.days.find(item => item.date === day) : undefined;
  const indices = day && insights && day !== localDay(new Date(data.updatedAt), data.place.tz) ? [] : insights?.lifeIndices;
  const value = (key: string) => indices?.find(item => item.key === key)?.description.trim() ?? '';
  const wash = value('carWashing');
  const cold = value('coldRisk');
  const dress = value('dressing');
  const temp = units === 'imperial' ? (current.feelsLike - 32) / 1.8 : current.feelsLike;
  const wind = current.wind.speed * (units === 'imperial' ? 1.609344 : 1);
  const { wet, dry, lowChance, reason: rain } = lifeRain(data, now);
  const { uvIndex: uv, humidity } = current;
  const feels = `当前体感 ${formatTemp(current.feelsLike, units)}`;
  const breeze = `风速 ${formatWind(current.wind.speed, units)}`;
  const strong = wind >= 39;
  const thick = /严寒|极冷|寒冷/.test(dress) || temp < 8;
  const noWash = /不宜|不适宜/.test(wash);
  const canWash = !noWash && /适宜/.test(wash);
  const aqi = data.air?.aqi;
  const poorAir = aqi !== undefined && aqi >= 100;
  const strongUvLater = uv !== undefined && uv < 3 && (today?.uvIndexMax ?? 0) >= 3
    && data.hours.some(h => now && Date.parse(h.at) > +now && (h.uvIndex ?? 0) >= 3 && localDay(new Date(h.at), data.place.tz) === day);
  const indoor = wet || strong || temp >= 32 || temp < 8 || poorAir;
  const range = today ? `今天 ${formatTemp(today.min, units)} 至 ${formatTemp(today.max, units)}` : feels;
  const uvNow = uv === undefined ? '当前紫外线指数暂缺' : `当前紫外线指数 ${uv}`;
  return [
    ['shirt', '穿衣', thick ? '适宜厚外套' : temp < 19 ? '带件薄外套' : '穿轻便衣物', {
      reason: thick && temp >= 8 ? `${feels}，穿衣指数提示${dress}` : feels,
      action: thick ? '外套里加一层针织衫，进屋方便脱。' : temp < 19 ? '选开衫或薄夹克，起风时穿上。' : '选透气上衣，进空调房再加一层。',
    }],
    ['uv', '防晒', uv === undefined ? '指数暂缺' : strongUvLater ? '稍后防晒' : uv >= 3 ? '注意防晒' : uv === 0 ? '无需防晒' : '紫外线弱', {
      reason: today?.uvIndexMax === undefined ? uvNow : `${uvNow}，今日最高 ${today.uvIndexMax}`,
      action: uv === undefined ? '白天外出先带上遮阳帽，出门前再查指数。' : strongUvLater ? '今天稍晚紫外线会增强，出门时带上遮阳帽。' : uv >= 3 ? '戴上宽檐帽，尽量沿树荫走。' : '长时间在户外时，留意逐时紫外线变化。',
    }],
    ['activity', '运动', indoor ? '宜室内运动' : '可适量活动', {
      reason: poorAir ? `当前空气质量指数 ${aqi}` : wet ? rain : strong ? breeze : feels,
      action: indoor ? '把户外跑改成室内快走或拉伸。' : '先慢走热身，再按体感加快步速。',
    }],
    ['car', '洗车', wet || noWash ? '暂缓洗车' : canWash ? '适宜洗车' : '留意雨情', {
      reason: wet ? rain : noWash || canWash ? `今日洗车指数为“${wash}”` : rain,
      action: wet ? '等路面干了再洗，减少泥水飞溅。' : noWash ? '先擦净车窗和后视镜，整车改天洗。' : canWash ? '选阴凉处洗车，洗后及时擦干水迹。' : '洗车前再查逐时预报，避开降水时段。',
    }],
    ['umbrella', '雨具', wet ? '记得带伞' : lowChance ? '降水可能小' : dry ? '不用带伞' : '关注降雨', {
      reason: rain,
      action: wet ? '随身带好雨具，鞋子选防滑的。' : dry ? '短途可轻装出门，晚归前再查雨情。' : '长时间在外，包里备一把折叠伞。',
    }],
    ['thermometer', '感冒', /不易|少发/.test(cold) ? '不易感冒' : /易发|易感冒/.test(cold) ? '易感冒' : '注意温差', {
      reason: cold ? `今日感冒指数为“${cold}”，${range}` : range,
      action: temp < 8 ? '外出护好颈部，运动后及时换掉汗湿的衣服。' : '进出空调房时增减衣物，出汗后及时换干衣。',
    }],
    ['wind', '出行', strong ? '注意强风' : wet ? '小心路滑' : '留意路况', {
      reason: strong ? breeze : wet ? rain : `${feels}，${breeze}`,
      action: strong ? '尽量少骑车，步行避开临时围挡。' : wet ? '多留几分钟，经过湿滑路面时放慢脚步。' : '步行可按平时节奏，骑行前留意风向。',
    }],
    ['hanger', '晾晒', wet || strong ? '宜室内晾晒' : dry ? '可户外晾晒' : '留意雨情', {
      reason: strong ? breeze : rain,
      action: strong ? '收好阳台衣架，把衣物移到室内。' : wet ? '衣物间留些空隙，放在室内通风处。' : dry ? '厚衣物翻面晾，出门前留意收衣时间。' : '先晾在有遮挡的地方，方便随时收回。',
    }],
    ['humidity', '舒适度', humidity === undefined ? '湿度暂缺' : humidity < 0.3 ? '空气干燥' : humidity > 0.7 ? '空气潮湿' : '湿度适中', {
      reason: humidity === undefined ? `室外湿度暂缺，${feels}` : `室外相对湿度 ${formatPercent(humidity)}`,
      action: humidity === undefined ? '先看室内湿度计，再决定是否加湿。' : humidity < 0.3 ? '室内也干燥时，再适量加湿。' : humidity > 0.7 ? '收好干衣物，室内返潮时开启除湿。' : '室内是否需要调湿，可以看湿度计再决定。',
    }],
  ] as const;
}

/** 出行只看尚未过去的三小时，缺测不视为零降水。 */
export function travelOutlook(data: ScreenBundle, now: Date) {
  const hours = data.hours.filter(hour => {
    const delta = Date.parse(hour.at) - now.getTime();
    return delta >= 0 && delta <= 3 * 3600_000;
  }).slice(0, 3);
  const { current } = data;
  const short = data.insights?.minutely ? rainWindow(data, now) : undefined;
  const imminent = (current.precip.mmPerHour ?? 0) > 0 || ['rain', 'drizzle', 'heavyRain'].includes(current.condition)
    || !!short?.rates.some(rate => rate > 0);
  const wetHours = hours.some(h => (h.pop ?? 0) >= 0.4 || (h.precipMm ?? 0) >= 0.2 || ['rain', 'drizzle', 'heavyRain'].includes(h.condition));
  const conditions = [current.condition, ...hours.map(h => h.condition)];
  const complete = continuousHours(hours, 3);
  const title = conditions.includes('thunder') ? '有雷雨，尽量避开露天路段'
    : conditions.some(c => c === 'snow' || c === 'heavySnow' || c === 'sleet') ? '有雨雪，出行留足时间'
    : current.wind.scale >= 6 ? '风力较强，尽量少骑行'
    : imminent || wetHours ? '出门带伞，留意路滑'
    : (current.uvIndex ?? 0) >= 6 ? '阳光强，出门做好遮挡'
    : complete && hours.every(h => h.pop !== undefined && h.pop < 0.2 && (h.precipMm ?? 0) === 0) ? '未来三小时降水可能性小'
    : '出门前留意天气变化';
  return { hours, title, complete, imminent, wetHours };
}

/** 只有连续的逐小时序列才能使用等间距横轴。不把实测之后整段零值画成空气突然转好。 */
export function airTrendForChart(data: ScreenBundle) {
  const trend = data.insights?.airTrend ?? [];
  if (trend.length < 2 || !data.air) return [];
  if (trend.some((p, i) => !Number.isFinite(p.aqi) || p.aqi < 0 ||
    (i > 0 && Date.parse(p.at) - Date.parse(trend[i - 1]!.at) !== 3600_000))) return [];
  if (data.air.aqi > 0 && trend.slice(1).every(p => p.aqi === 0)) return [];
  return trend;
}

/** 温差和当下风险优先。缺少预报时不生成泛泛的出行结论。 */
export function travelInsights(data: ScreenBundle, now: Date, insights: SmartInsight[]): SmartInsight[] {
  const { hours, title, imminent, wetHours } = travelOutlook(data, now);
  const items = insights.filter(item => item.id === 'temperature');
  const commute = insights.find(item => item.id === 'commute');
  const { current } = data;
  const urgent = [current, ...hours].some(h => ['thunder', 'snow', 'heavySnow', 'sleet'].includes(h.condition)) || current.wind.scale >= 6;
  const upcomingRain = insights.find(item => item.id === 'rain' && item.action === 'hourly');
  if (commute && !urgent && (!imminent || commute.topics?.includes('rain'))) {
    items.push(commute);
  } else if (upcomingRain && !imminent && !urgent) {
    items.push(upcomingRain);
  } else if (title !== '出门前留意天气变化') {
    const wind = current.wind.scale >= 6 ? ' · 风力 ' + current.wind.scale + ' 级' : '';
    const detail = current.text + ' · 体感 ' + formatTemp(current.feelsLike, data.units) + wind;
    items.push({ id: 'commute', eyebrow: '出门前', title, detail, score: 80, action: 'hourly' });
  }
  for (const item of insights) {
    if (item.id === 'air' || (item.action === 'week' && !imminent && !wetHours && !urgent)) items.push(item);
  }
  return items;
}

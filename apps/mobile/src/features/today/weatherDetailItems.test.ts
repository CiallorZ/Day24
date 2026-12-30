/// <reference types="jest" />
import type { ScreenBundle } from '@day24/contract';
import { rainWindow } from './homeForecast';
import { imminentRain, lifeTiles, travelInsights, travelOutlook, weatherDetailItems, weatherFactDetails } from './weatherDetailItems';

function bundle(units: 'metric' | 'imperial', dewPoint: number | undefined, mmPerHour = 0): ScreenBundle {
  return {
    units,
    current: {
      observedAt: '2026-12-24T08:00:00Z',
      condition: 'cloudy',
      text: '多云',
      temperature: 9,
      feelsLike: 7,
      humidity: 0.44,
      dewPoint,
      pressure: 1030,
      visibility: units === 'metric' ? 24 : 15,
      cloudCover: 0,
      wind: { speed: units === 'metric' ? 16 : 10, gust: units === 'metric' ? 31 : 19, scale: 4, degree: 45, compass: '东北' },
      precip: { mmPerHour, type: mmPerHour > 0 ? 'rain' : 'none' },
    },
  } as ScreenBundle;
}

test('风况独立于两列指标，露点公制显示摄氏读数', () => {
  const facts = weatherFactDetails(bundle('metric', -2));
  expect(facts.wind).toEqual({ label: '风', value: '东北风 4 级 · 16 km/h' });
  expect(facts.metrics.map(item => `${item.label}:${item.value}`)).toEqual([
    '相对湿度:44%',
    '阵风:31 km/h',
    '海平面气压:1030 hPa',
    '能见度:24 km',
    '云量:0%',
    '露点:-2°',
  ]);
});

test('英制露点保留华氏单位，风速、能见度与降水同步换算', () => {
  const facts = weatherFactDetails(bundle('imperial', 28, 3.4));
  expect(facts.wind.value).toBe('东北风 4 级 · 10 mph');
  expect(facts.metrics).toContainEqual({ label: '露点', value: '28°F' });
  expect(facts.metrics).toContainEqual({ label: '阵风', value: '19 mph' });
  expect(facts.metrics).toContainEqual({ label: '能见度', value: '15 mi' });
  expect(facts.metrics).toContainEqual({ label: '降水强度', value: '0.13 in/h' });
});

test('露点与阵风缺测时显示暂缺而不是编造读数', () => {
  const facts = weatherFactDetails({
    ...bundle('metric', undefined),
    current: {
      ...bundle('metric', undefined).current,
      wind: { speed: 8, scale: 3, degree: 90, compass: '东' },
    },
  });
  expect(facts.metrics).toContainEqual({ label: '露点', value: '暂缺' });
  expect(facts.metrics).toContainEqual({ label: '阵风', value: '暂缺' });
});

test('生活九格不把缺测当成晴天，临近降水优先提示带伞', () => {
  const data = { ...bundle('metric', -2, 0), hours: [] };
  expect(lifeTiles(data)).toHaveLength(9);
  expect(lifeTiles(data)[4][2]).toBe('关注降雨');
  const rain = { ...data, insights: { lifeIndices: [], minutely: { precipitation: [0, 0.2] } } } as unknown as ScreenBundle;
  expect(imminentRain(rain)).toBe(true);
  expect(lifeTiles(rain)[4][2]).toBe('记得带伞');
  expect(lifeTiles(rain)[4][3].reason).toContain('短时预报');
});

const now = new Date('2026-12-24T16:30:00Z');
function lifeSample(): ScreenBundle {
  return {
    ...bundle('metric', -2),
    place: { tz: 'Asia/Shanghai' },
    updatedAt: now.toISOString(),
    alerts: [],
    days: [{ date: '2026-12-24', min: 1, max: 10 }, { date: '2026-12-25', min: 5, max: 15, uvIndexMax: 8 }],
    hours: Array.from({ length: 8 }, (_, i) => ({
      at: new Date(Date.UTC(2026, 11, 24, 16 + i)).toISOString(),
      condition: 'cloudy', pop: i === 0 || i === 7 ? 1 : 0.1,
    })),
    insights: {
      lifeIndices: [{ key: 'carWashing', description: '较适宜' }, { key: 'coldRisk', description: '不易发' }],
      coverage: { minutelyAvailable: true },
    },
  } as unknown as ScreenBundle;
}

test('各格给出当天依据和不同的行动，按地点日期取温度范围，缺失的紫外线不按零处理', () => {
  const data = lifeSample();
  const tiles = lifeTiles(data, now);
  expect(new Set(tiles.map(tile => tile[3].action)).size).toBe(9);
  for (const [, , summary, { reason, action }] of tiles) {
    expect(reason).not.toMatch(/^$|undefined|NaN/);
    expect(action).not.toBe(summary);
  }
  expect(tiles[0][3].reason).toContain('体感 7°');
  expect(tiles[1][3].reason).toContain('暂缺');
  expect(tiles[1][3].reason).toContain('今日最高 8');
  expect(tiles[3][3].reason).toContain('较适宜');
  expect(tiles[5][3].reason).toContain('不易发');
  expect(tiles[5][3].reason).toContain('5° 至 15°');
  expect(tiles[8][3].reason).toContain('44%');
  data.updatedAt = '2026-12-24T15:59:00Z';
  expect(lifeTiles(data, now)[5][3].reason).not.toContain('不易发');
});

test('只采纳未来六小时和未过期的短时预报，降水覆盖洗车指数，缺小时不承诺无雨', () => {
  const data = lifeSample();
  data.updatedAt = new Date(+now - 15 * 60000).toISOString();
  data.insights!.minutely = { precipitation: [1, 0, 0], probability: [], accumulation: [], stepMinutes: 15 };
  expect(lifeTiles(data, now)[4][2]).toBe('降水可能小');
  data.insights!.minutely.precipitation[2] = 1;
  expect(lifeTiles(data, now)[4][3].reason).toContain('15 分钟后');
  data.insights!.minutely = undefined;
  data.hours.splice(2, 1);
  expect(lifeTiles(data, now)[4][2]).toBe('关注降雨');
  data.hours[1]!.pop = 0.75;
  const tiles = lifeTiles(data, now);
  expect(tiles[3][2]).toBe('暂缓洗车');
  for (const i of [2, 3, 4, 6, 7]) expect(tiles[i]![3].reason).toContain('75%');
});

test('英制依据保留体感、风速与降水单位，运动优先解释空气质量', () => {
  const data = lifeSample();
  data.units = 'imperial';
  data.current.feelsLike = 74;
  data.current.wind.speed = 26;
  data.current.uvIndex = 7;
  data.current.precip.mmPerHour = 3.4;
  data.air = { aqi: 125 } as ScreenBundle['air'];
  const tiles = lifeTiles(data, now);
  expect(tiles[0][3].reason).toContain('74°F');
  expect(tiles[1][3].reason).toContain('指数 7');
  expect(tiles[2][3].reason).toContain('125');
  expect(tiles[4][3].reason).toContain('0.13 in/h');
  expect(tiles[6][3].reason).toContain('26 mph');
  expect(tiles[7][3].reason).toContain('26 mph');
});

test('出行窗口按预报时间过滤，过去的降雨不影响当前建议，缺值不报晴', () => {
  const now = new Date('2026-12-27T09:30:00Z');
  const hours = [9, 10, 11, 12, 13].map(h => ({
    at: new Date(Date.UTC(2026, 11, 27, h)).toISOString(), condition: 'cloudy', pop: h === 9 || h === 13 ? 1 : 0,
  })) as ScreenBundle['hours'];
  const data = { ...bundle('metric', 1), hours };
  expect(travelOutlook(data, now).hours).toEqual(hours.slice(1, 4));
  expect(travelOutlook(data, now).title).toContain('降水可能性小');
  expect(travelOutlook({ ...data, hours: [] }, now).title).not.toContain('降水可能性小');
  const rainy = { ...data, updatedAt: now.toISOString(), alerts: [], insights: { coverage: { minutelyAvailable: true }, minutely: { precipitation: [0, 0.3] } } } as unknown as ScreenBundle;
  expect(travelOutlook(rainy, now).title).toContain('带伞');
  expect(weatherDetailItems(rainy)).not.toContain('minutely');
});

test('三日预报下温差在前，出行建议依据风雨变化，缺测不推断无雨', () => {
  const data = bundle('metric', undefined);
  data.hours = [];
  const now = new Date(data.current.observedAt);
  expect(travelInsights(data, now, [])).toEqual([]);
  data.current.wind.scale = 7;
  const advice = travelInsights(data, now, [
    { id: 'temperature', eyebrow: '温差提醒', title: '早晚温差大', detail: '多带一件', score: 44, action: 'hourly' },
  ]);
  expect(advice.map(i => i.id)).toEqual(['temperature', 'commute']);
  expect(advice[1]?.title).toContain('风力');
});

test('过期、已过去或未覆盖的分钟降水不触发带伞，实况微量降水不显示为零', () => {
  const data = lifeSample();
  data.updatedAt = new Date(+now - 15 * 60000).toISOString();
  data.insights!.minutely = { precipitation: [1, 0, 0], probability: [], accumulation: [], stepMinutes: 15 };
  expect(travelOutlook(data, now).imminent).toBe(false);
  data.insights!.minutely.precipitation[1] = 1;
  expect(travelOutlook(data, now).imminent).toBe(true);
  data.insights!.coverage.minutelyAvailable = false;
  expect(travelOutlook(data, now).imminent).toBe(false);
  data.current.precip.mmPerHour = 0.02;
  expect(weatherFactDetails(data).metrics).toContainEqual({ label: '降水强度', value: '<0.1 mm/h' });
});

test('雨量与低概率冲突时不承诺干燥，日内紫外线增强只看未来时段', () => {
  const data = lifeSample();
  data.current.uvIndex = 0;
  data.hours[1]!.uvIndex = 6;
  data.hours[1]!.precipMm = 0.1;
  expect(travelOutlook(data, now).title).not.toContain('降水可能性小');
  const tiles = lifeTiles(data, now);
  expect(tiles[4][2]).toBe('关注降雨');
  expect(tiles[1][2]).toBe('稍后防晒');
  data.hours[1]!.uvIndex = 0;
  expect(lifeTiles(data, now)[1][2]).not.toBe('稍后防晒');
});

test('无雨时不笼统承诺出行安全，强风仍保留提醒', () => {
  const data = lifeSample();
  data.insights!.minutely = { precipitation: Array(120).fill(0), probability: [], accumulation: [] };
  expect(rainWindow(data, now)).toMatchObject({ dry: true, showHint: false });
  data.insights!.minutely.precipitation = Array(97).fill(0);
  expect(rainWindow(data, now)).toMatchObject({ minutes: 97, hint: '', showHint: false });
  data.current.wind.scale = 6;
  expect(rainWindow(data, now)).toMatchObject({ dry: true, showHint: true });
});

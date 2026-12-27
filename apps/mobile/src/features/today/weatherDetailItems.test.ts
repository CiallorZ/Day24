import { imminentRain, lifeTiles, travelOutlook, weatherDetailItems } from './weatherDetailItems';
/// <reference types="jest" />
import type { ScreenBundle } from '@day24/contract';
import { weatherFactDetails } from './weatherDetailItems';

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
  const rainy = { ...data, insights: { minutely: { precipitation: [0, 0.3] } } } as ScreenBundle;
  expect(travelOutlook(rainy, now).title).toContain('带伞');
  expect(weatherDetailItems(rainy)).not.toContain('minutely');
});

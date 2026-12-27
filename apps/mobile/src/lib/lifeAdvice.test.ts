/// <reference types="jest" />
import type { ScreenBundle } from '@day24/contract';
import { lifeTiles } from '../features/today/weatherDetailItems';
import { lifeAdvice, lifeTileCopy } from './lifeAdvice';

describe('生活建议九宫格', () => {
  const scenarios = [
    { name: '缺测', feelsLike: 14, speed: 8, uvIndex: undefined, humidity: undefined, pop: undefined, wash: '', cold: '' },
    { name: '干冷', feelsLike: 4, speed: 10, uvIndex: 1, humidity: 0.2, pop: 0.1, wash: '适宜', cold: '较易发' },
    { name: '闷热有雨', feelsLike: 32, speed: 16, uvIndex: 4, humidity: 0.9, pop: 0.6, wash: '适宜', cold: '不易发' },
    { name: '强风', feelsLike: 21, speed: 42, uvIndex: 3, humidity: 0.6, pop: 0.3, wash: '不适宜', cold: '易发' },
  ];

  it.each(scenarios)('$name：九条短语互异，每条最多五字，读屏保留分类', ({
    feelsLike, speed, uvIndex, humidity, pop, wash, cold,
  }) => {
    const data = {
      units: 'metric',
      current: { feelsLike, wind: { speed }, condition: 'cloudy', precip: { type: 'none' }, uvIndex, humidity },
      hours: pop === undefined ? [] : Array.from({ length: 6 }, () => ({ pop })),
      insights: wash ? { lifeIndices: [
        { key: 'carWashing', description: wash },
        { key: 'coldRisk', description: cold },
      ] } : undefined,
    } as ScreenBundle;
    const tiles = lifeTiles(data);
    const captions = tiles.map(([, label, advice]) => {
      const { text, accessibilityLabel } = lifeTileCopy(label, advice);
      expect(text).toMatch(/^[\p{Script=Han}]{1,5}$/u);
      expect(accessibilityLabel).toContain(text);
      expect(accessibilityLabel.split(label)).toHaveLength(2);
      return text;
    });
    expect(tiles).toHaveLength(9);
    expect(new Set(captions).size).toBe(9);
    if (pop === undefined) {
      expect(captions).toEqual(expect.arrayContaining(['紫外线暂缺', '湿度暂缺', '关注降雨', '洗车看雨情', '晾晒防雨']));
    } else if (pop >= 0.4) {
      expect(captions).toEqual(expect.arrayContaining(['记得带伞', '暂缓洗车', '宜室内晾晒']));
    }
  });
});

describe('lifeAdvice', () => {
  it('把“较不适宜”判为不适合洗车', () => {
    expect(lifeAdvice({ key: 'carWashing', index: '3', description: '较不适宜' })).toContain('不太适合洗车');
  });

  it('保留“适宜”的正向建议', () => {
    expect(lifeAdvice({ key: 'carWashing', index: '2', description: '较适宜' })).toContain('想洗车可以安排');
  });

  it('把“不易发”判为感冒风险不高', () => {
    const advice = lifeAdvice({ key: 'coldRisk', index: '1', description: '不易发' });
    expect(advice).toContain('风险不高');
    expect(advice).not.toContain('偏高');
  });

  it('区分“较易发”和“易发”', () => {
    expect(lifeAdvice({ key: 'coldRisk', index: '2', description: '较易发' })).toContain('天气变化有点大');
    expect(lifeAdvice({ key: 'coldRisk', index: '3', description: '易发' })).toContain('风险偏高');
  });

  it('不把上游原始分值带进建议文案', () => {
    expect(lifeAdvice({ key: 'dressing', index: '2', description: '很热' })).not.toContain('2');
  });
});

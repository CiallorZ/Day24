import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WeatherCode, WeatherText } from '../packages/contract/src/index.js';
import { mockProvider } from '../apps/mobile/src/data/providers/mock.js';

const request = { place: { id: 'sg', name: '新加坡', lat: 1.35, lon: 103.82, tz: 'Asia/Singapore' }, hours: 24, days: 7, units: 'metric', aqiScale: 'cn' } as const;

test('每种示例天气使用相同契约，当前现象与逐时和标签一致', async () => {
  await Promise.all(WeatherCode.options.map(async (condition) => {
    const data = await mockProvider.getScreen({ ...request, mockWeather: condition });
    assert.equal(data.current.condition, condition);
    assert.equal(data.current.text, WeatherText[condition]);
    assert.equal(data.hours[0]?.condition, condition);
    assert.equal(data.days[0]?.condition, condition);
    assert.match(data.attribution.text, /天气动效预览/);
    if (condition === 'snow') assert.ok(data.current.temperature < 5);
  }));
  const automatic = await mockProvider.getScreen(request);
  assert.equal(automatic.attribution.text, '本地示例数据');
});

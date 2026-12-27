import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mockProvider } from '../apps/mobile/src/data/providers/mock.js';
import { lifeTiles, weatherDetailItems } from '../apps/mobile/src/features/today/weatherDetailItems.js';

const place = { id: 'sg', name: '新加坡', lat: 1.3521, lon: 103.8198, tz: 'Asia/Singapore' };

test('降水已在温度下方分页展示，详情区保留实况且不重复雨情', async () => {
  const data = await mockProvider.getScreen({ place, hours: 48, days: 7, units: 'metric', aqiScale: 'cn' });
  assert.deepEqual(weatherDetailItems(data), ['air', 'life', 'facts']);
  data.insights = {
    lifeIndices: [{ key: 'comfort', title: '体感舒适度', index: '舒适', description: '适合户外活动' }],
    airTrend: [],
    minutely: { precipitation: [0, 0.8], probability: [0, 0.9], accumulation: [0, 0.1] },
    coverage: { hourlyCount: 48, dailyCount: 7, minutelyAvailable: true, alertsAvailable: false },
  };
  assert.deepEqual(weatherDetailItems(data), ['air', 'life', 'facts']);
});

test('空气与扩展信息缺失时不创建空白卡片', async () => {
  const data = await mockProvider.getScreen({ place, hours: 48, days: 7, units: 'metric', aqiScale: 'cn' });
  data.air = null;
  assert.equal(lifeTiles(data).length, 9);
  assert.deepEqual(weatherDetailItems(data), ['life', 'facts']);
});

test('单项生活指数也能由实况补齐九格，仅展示一次防晒建议', async () => {
  const data = await mockProvider.getScreen({ place, hours: 48, days: 7, units: 'metric', aqiScale: 'cn' });
  data.insights = {
    lifeIndices: [{ key: 'ultraviolet', title: '紫外线', index: '1', description: '最弱' }],
    airTrend: [],
    coverage: { hourlyCount: 48, dailyCount: 7, minutelyAvailable: false, alertsAvailable: true },
  };
  assert.deepEqual(weatherDetailItems(data), ['air', 'life', 'facts']);
  assert.equal(lifeTiles(data).filter(tile => tile[1] === '防晒').length, 1);
});

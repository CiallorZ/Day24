import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mockProvider } from '../apps/mobile/src/data/providers/mock.js';
import { weatherDetailItems } from '../apps/mobile/src/features/today/weatherDetailItems.js';

const place = { id: 'sg', name: '新加坡', lat: 1.3521, lon: 103.8198, tz: 'Asia/Singapore' };

test('天气详情保持信息优先级并始终保留实况字段', async () => {
  const data = await mockProvider.getScreen({ place, hours: 48, days: 7, units: 'metric', aqiScale: 'cn' });
  assert.deepEqual(weatherDetailItems(data), ['air', 'facts']);
  data.insights = {
    lifeIndices: [{ key: 'comfort', title: '体感舒适度', index: '舒适', description: '适合户外活动' }],
    airTrend: [],
    minutely: { precipitation: [], probability: [], accumulation: [] },
    coverage: { hourlyCount: 48, dailyCount: 7, minutelyAvailable: true, alertsAvailable: false },
  };
  assert.deepEqual(weatherDetailItems(data), ['minutely', 'air', 'life', 'facts']);
});

test('空气与扩展信息缺失时不创建空白卡片', async () => {
  const data = await mockProvider.getScreen({ place, hours: 48, days: 7, units: 'metric', aqiScale: 'cn' });
  data.air = null;
  assert.deepEqual(weatherDetailItems(data), ['facts']);
});

test('紫外线只由专用模块展示，不在生活建议里重复', async () => {
  const data = await mockProvider.getScreen({ place, hours: 48, days: 7, units: 'metric', aqiScale: 'cn' });
  data.insights = {
    lifeIndices: [{ key: 'ultraviolet', title: '紫外线', index: '1', description: '最弱' }],
    airTrend: [],
    coverage: { hourlyCount: 48, dailyCount: 7, minutelyAvailable: false, alertsAvailable: true },
  };
  assert.deepEqual(weatherDetailItems(data), ['air', 'facts']);
});

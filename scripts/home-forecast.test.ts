import assert from 'node:assert/strict';
import { test } from 'node:test';
import { windForce } from '../packages/core/src/num.js';
import { mockProvider } from '../apps/mobile/src/data/providers/mock.js';
import { forecastDayName } from '../apps/mobile/src/lib/format.js';
import { alertAge, forecastTop, hourlyPlot, rainNotice, rainWindow } from '../apps/mobile/src/features/today/homeForecast.js';
import { airTrendForChart, lifeTiles } from '../apps/mobile/src/features/today/weatherDetailItems.js';

const now = new Date('2026-12-28T07:24:36+08:00');
const place = { id: 'sample', name: '顺德区', lat: 22.8, lon: 113.3, tz: 'Asia/Shanghai' };

async function sample() {
  const data = await mockProvider.getScreen({ place, hours: 48, days: 7, units: 'metric', aqiScale: 'cn' });
  data.updatedAt = now.toISOString();
  data.current = { ...data.current, condition: 'clear', temperature: 7, feelsLike: 7, humidity: 0.47, uvIndex: 0,
    wind: { speed: 9, scale: 2, degree: 0, compass: '北' }, precip: { mmPerHour: 0, type: 'none' } };
  if (data.air) data.air.aqi = 36;
  data.hours = [7, 8, 9, 11, 13, 14].map((temperature, i) => ({
    at: new Date(Date.UTC(2026, 11, 27, 23 + i)).toISOString(), condition: 'clear', temperature, feelsLike: temperature, windSpeed: 9, pop: 0, precipMm: 0,
  }));
  data.alerts = [];
  data.insights = {
    lifeIndices: [{ key: 'carWashing', title: '洗车', index: '1', description: '适宜' },
      { key: 'coldRisk', title: '感冒', index: '3', description: '易发' }],
    airTrend: [], coverage: { hourlyCount: 6, dailyCount: 3, alertsAvailable: true, minutelyAvailable: true },
    minutely: { precipitation: Array(120).fill(0), probability: [], accumulation: [] },
  };
  return data;
}

test('顺德清晨样例按当地日期、气温、风速与源文案展示', async () => {
  const data = await sample();
  assert.deepEqual(['28', '29', '30'].map(d => forecastDayName('2026-12-' + d, now, place.tz)), ['今天', '明天', '周三']);
  assert.equal(alertAge(new Date(+now - 20 * 3600_000).toISOString(), now), '20 小时前更新');
  const points = hourlyPlot(data.hours, now);
  assert.equal(points.length, 6);
  assert.equal(points[0]!.fraction, 1);
  assert.equal(points[5]!.fraction, 0);
  assert.equal(points[1]!.connected, true);
  assert.equal(hourlyPlot(data.hours.filter((_, i) => i !== 2), now)[2]!.connected, false);
  assert.deepEqual(lifeTiles(data).slice(0, 6).map(t => t[2]), ['适宜厚外套', '无需防晒', '宜室内运动', '适宜洗车', '不用带伞', '易感冒']);
});

test('风级从零开始，英制和公制在边界上保持一致', () => {
  for (const [i, speed] of [0, 1, 6, 12, 20, 29, 39, 50, 62, 75, 89, 103, 118].entries()) {
    assert.equal(windForce(speed), i);
    assert.equal(windForce(speed * 0.621371, 'imperial'), i);
  }
  assert.equal(windForce(9), 2);
});

test('降水缺测、过期和当前有雨时不展示无雨结论', async () => {
  const data = await sample();
  assert.equal(rainWindow(data, now).title, '2 小时内无降雨');
  assert.equal(rainWindow(data, now).hint, '放心出行吧');
  assert.equal(rainWindow(data, new Date(+now + 600_000)).title, '110 分钟内无降雨');
  assert.equal(rainWindow(data, new Date(+now + 7200_000)).dry, false);
  data.current.precip.mmPerHour = 1;
  assert.equal(rainWindow(data, now).dry, false);
  data.current.precip.mmPerHour = 0;
  data.insights!.minutely!.precipitation[0] = -1;
  assert.equal(rainWindow(data, now).title, '降水预报暂缺');
});

test('整段零值和缺小时不画误导性趋势，独立零值仍保留', async () => {
  const data = await sample();
  const trend = data.hours.map((h, i) => ({ at: h.at, aqi: i ? 0 : 36 }));
  data.insights!.airTrend = trend;
  assert.deepEqual(airTrendForChart(data), []);
  trend[3]!.aqi = 22;
  assert.equal(airTrendForChart(data).length, 6);
  trend.splice(2, 1);
  assert.deepEqual(airTrendForChart(data), []);
});

test('短时降水按实际区间计时，扣除首段已过时间并覆盖最后一段', async () => {
  const data = await sample();
  const rain = data.insights!.minutely!;
  rain.stepMinutes = 15;
  rain.precipitation = [0, 0, 1, 1, 0, 0, 0, 2];
  rain.description = '未来两小时无降水';
  const full = rainWindow(data, now);
  assert.equal(full.title, '约 30 分钟后有降水');
  assert.equal(full.minutes, 120);
  assert.equal(full.rates[120], 2);
  const partial = rainWindow(data, new Date(+now + 600_000));
  assert.equal(partial.title, '约 20 分钟后有降水');
  assert.equal(partial.minutes, 110);
  assert.equal(partial.rates[19], 0);
  assert.equal(partial.rates[20], 1);
});

test('首页只提示有效的临近降水，过期或一小时之外的数据保留在预报区', async () => {
  const data = await sample();
  const rates = data.insights!.minutely!.precipitation;
  assert.equal(rainNotice(rainWindow(data, now), data), null);
  rates[62] = 2;
  rates[3] = 0.01;
  assert.equal(rainNotice(rainWindow(data, now), data), null);
  assert.equal(rainNotice(rainWindow(data, new Date(+now + 600_000)), data), '约 52 分钟后有降水');
  data.current.condition = 'rain';
  assert.equal(rainNotice(rainWindow(data, now), data), '当前有降水');
  assert.equal(rainNotice(rainWindow(data, new Date(+now + 3_700_000)), data), null);
  assert.equal(forecastTop(840, 100), 488);
  assert.equal(forecastTop(330, 100), 0);
});

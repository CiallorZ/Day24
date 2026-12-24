/**
 * 映射层测试：单位换算与天气码翻译。**换错单位是天气 App 最丢人的 bug**，
 * 所以这里对每一类换算都钉死一个数字。
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isNightAt, mapAir, mapCurrent, mapHour, mapWarning, roundFraction, toWeatherCode, type QwCurrent, type QwHour } from './mappers.js';

const cur: QwCurrent = {
  validTime: '2026-12-20T12:00+08:00',
  condition: { text: '多云', code: '101' },
  temperature: { value: 30, unit: '°C' },
  feelsLike: { value: 34, unit: '°C' },
  humidity: 0.78,
  wind: { direction: { degree: 135, compass: '东南' }, speed: { value: 14, unit: 'km/h' }, scale: 3 },
  windGust: { value: 22, unit: 'km/h' },
  precipitation: { amount: { value: 0, unit: 'mm' }, intensity: { value: 0, unit: 'mm/h' }, type: 'none' },
  pressure: { value: 1010, unit: 'hPa' },
  visibility: { value: 18, unit: 'km' },
  dewPoint: { value: 26, unit: '°C' },
  cloudCover: 0.42,
  uvIndex: 6,
};

test('metric 直通：不做任何数学', () => {
  const m = mapCurrent(cur, 'metric', false);
  assert.equal(m.temperature, 30);
  assert.equal(m.wind.speed, 14);
  assert.equal(m.visibility, 18);
  assert.equal(m.feelsLike, 34);
});

test('湿度、云量与降水概率保留三位小数', () => {
  assert.equal(roundFraction(0.1124), 0.112);
  assert.equal(roundFraction(0.0044), 0.004);
  const m = mapCurrent({ ...cur, humidity: 0.1124, cloudCover: 0.0044 }, 'metric', false);
  assert.equal(m.humidity, 0.112);
  assert.equal(m.cloudCover, 0.004);
});

test('和风缺测紫外线与云量保持缺测，不写成 0', () => {
  const missing = { ...cur };
  delete missing.uvIndex;
  delete missing.cloudCover;
  const m = mapCurrent(missing, 'metric', false);
  assert.equal(m.uvIndex, undefined);
  assert.equal(m.cloudCover, undefined);
  const zero = mapCurrent({ ...cur, uvIndex: 0, cloudCover: 0 }, 'metric', false);
  assert.equal(zero.uvIndex, 0);
  assert.equal(zero.cloudCover, 0);
});

test('imperial 换算：℉ / mph / mi 各留一位精度', () => {
  const m = mapCurrent(cur, 'imperial', false);
  assert.equal(m.temperature, 86); // 30℃ = 86℉
  assert.equal(m.wind.speed, 8.7); // 14 km/h ≈ 8.7 mph
  assert.equal(m.visibility, 11.2); // 18 km ≈ 11.2 mi
});

test('天气码：101 多云 → partlyCloudy；100 白天/夜间分开', () => {
  assert.equal(toWeatherCode('101'), 'partlyCloudy');
  assert.equal(toWeatherCode('100', false), 'clear');
  assert.equal(toWeatherCode('100', true), 'clearNight');
  assert.equal(toWeatherCode('150'), 'clearNight');
  assert.equal(toWeatherCode('104'), 'overcast');
  assert.equal(toWeatherCode('302'), 'thunder');
  assert.equal(toWeatherCode('400'), 'snow');
  assert.equal(toWeatherCode(undefined), 'unknown');
  assert.equal(toWeatherCode('not-a-code'), 'unknown');
});

test('缺 text 时用天气码补中文文案', () => {
  const m = mapCurrent({ ...cur, condition: { text: '', code: '305' } }, 'metric', false);
  assert.ok(m.text.length > 0, '文案不能为空');
});

test('夜间判定跨零点也正确', () => {
  const tz = 'Asia/Singapore';
  assert.equal(isNightAt(new Date('2026-12-20T23:00:00+08:00'), '06:58', '19:03', tz), true);
  assert.equal(isNightAt(new Date('2026-12-20T03:00:00+08:00'), '06:58', '19:03', tz), true);
  assert.equal(isNightAt(new Date('2026-12-20T12:00:00+08:00'), '06:58', '19:03', tz), false);
});

test('逐时：降水概率 0..1 被夹住，不会传出 78 这种值', () => {
  const hour: QwHour = {
    forecastTime: '2026-12-20T16:00+08:00',
    condition: { text: '雷阵雨', code: '302' },
    temperature: { value: 28, unit: '°C' },
    feelsLike: { value: 32, unit: '°C' },
    wind: { speed: { value: 18, unit: 'km/h' } },
    precipitation: { amount: { value: 4.2, unit: 'mm' }, probability: 0.78 },
  };
  const h = mapHour(hour, 'metric', false);
  assert.equal(h.pop, 0.78);
  assert.equal(h.condition, 'thunder');
  assert.equal(h.precipMm, 4.2);

  const pct = mapHour({ ...hour, precipitation: { ...hour.precipitation, probability: 78 } }, 'metric', false);
  assert.ok(pct.pop !== undefined && pct.pop <= 1 && pct.pop >= 0, `probability=78 应被归一，得到 ${pct.pop}`);
});

test('空气质量：优先取所选标准的指数', () => {
  const dto = {
    indexes: [
      { code: 'us-epa', aqi: 58, category: 'Moderate', primaryPollutant: { name: 'PM2.5' } },
      { code: 'cn-mee', aqi: 42, category: '优', primaryPollutant: { name: 'PM2.5' } },
    ],
    pollutants: [{ code: 'pm2p5', concentration: { value: 18, unit: 'µg/m³' } }],
  };
  assert.equal(mapAir(dto, 'cn').aqi, 42);
  assert.equal(mapAir(dto, 'cn').scale, 'cn');
  assert.equal(mapAir(dto, 'us').aqi, 58);
  assert.equal(mapAir(dto, 'us').scale, 'us');
});

test('预警：级别映射到四档，识别不出的级别标 unknown（不猜）', () => {
  const a = mapWarning({ id: '1', title: '暴雨黄色预警', severityColor: 'Yellow', typeName: '暴雨' });
  assert.equal(a.level, 'yellow');
  assert.equal(a.type, '暴雨');
  assert.ok(a.issuedAt.length > 0);
  const b = mapWarning({ id: '2', title: 'X', severityColor: '未知' });
  assert.equal(b.level, 'unknown');
  // 只给标题时，从标题里找颜色
  const c = mapWarning({ id: '3', title: '高温橙色预警' });
  assert.equal(c.level, 'orange');
  const official = mapWarning({
    id: '4',
    headline: '临桂区气象台更新大风蓝色预警信号',
    color: { code: 'blue' },
    eventType: { name: '大风' },
    issuedTime: '2025-10-24T11:19+08:00',
    expireTime: '2025-10-25T11:19+08:00',
    senderName: '临桂区气象台',
    description: '继续发布大风蓝色预警信号。',
  });
  assert.equal(official.level, 'blue');
  assert.equal(official.type, '大风');
  assert.equal(official.title.includes('蓝色'), true);
  assert.equal(official.expiresAt, '2025-10-25T11:19+08:00');
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { iaqiHj633, primaryPollutantHj633, so2SlidingAverage24h, withPrimaryPollutant } from './hj633.js';

test('HJ 633 IAQI 在分档端点上对齐国标指数', () => {
  assert.equal(iaqiHj633('pm2_5', 35), 50);
  assert.equal(iaqiHj633('pm2_5', 75), 100);
  assert.equal(iaqiHj633('o3', 160), 50);
  assert.equal(iaqiHj633('o3', 200), 100);
  assert.equal(iaqiHj633('co', 5), 50);
});

test('SO₂ 24 小时分档延伸到 IAQI 500，1000 µg/m³ 插值为 225 而不是封顶 200', () => {
  assert.equal(iaqiHj633('so2', 800, '24h'), 200);
  assert.equal(iaqiHj633('so2', 1000, '24h'), 225);
  assert.equal(iaqiHj633('so2', 1600, '24h'), 300);
  assert.equal(iaqiHj633('so2', 2100, '24h'), 400);
  assert.equal(iaqiHj633('so2', 2620, '24h'), 500);
  assert.equal(iaqiHj633('so2', 1000, '1h'), 200);
  assert.equal(so2SlidingAverage24h(Array(24).fill(1000)), 1000);
  assert.equal(so2SlidingAverage24h(Array(12).fill(1000)), undefined);
});

test('AQI 不超过 50 时不标识首要污染物，超过后取 IAQI 最大项', () => {
  const pollutants = [
    { key: 'pm2_5' as const, value: 20, unit: 'µg/m³' },
    { key: 'pm10' as const, value: 40, unit: 'µg/m³' },
    { key: 'o3' as const, value: 180, unit: 'µg/m³' },
    { key: 'no2' as const, value: 30, unit: 'µg/m³' },
    { key: 'so2' as const, value: 10, unit: 'µg/m³' },
    { key: 'co' as const, value: 0.6, unit: 'mg/m³' },
  ];
  assert.equal(primaryPollutantHj633({ aqi: 42, scale: 'cn', pollutants }), null);
  assert.equal(primaryPollutantHj633({ aqi: 78, scale: 'cn', pollutants }), 'O₃');
  assert.equal(primaryPollutantHj633({ aqi: 78, scale: 'us', pollutants }), null);
});

test('已有上游首要污染物时保持原值，缺测时按 HJ 633 补齐', () => {
  const air = {
    at: '2026-12-24T00:00:00Z',
    aqi: 88,
    scale: 'cn' as const,
    category: '良',
    primary: null,
    pollutants: [
      { key: 'pm2_5' as const, value: 68, unit: 'µg/m³' },
      { key: 'o3' as const, value: 90, unit: 'µg/m³' },
    ],
  };
  assert.equal(withPrimaryPollutant(air)?.primary, 'PM2.5');
  assert.equal(withPrimaryPollutant({ ...air, primary: 'PM10' })?.primary, 'PM10');
});

test('国标 AQI 不超过 50 时清除上游首要污染物，拉萨与新加坡优级夹具为空', () => {
  const lhasa = {
    at: '2026-12-24T13:46:56.000Z',
    aqi: 30,
    scale: 'cn' as const,
    category: '优',
    primary: 'O₃',
    pollutants: [
      { key: 'pm2_5' as const, value: 12, unit: 'µg/m³' },
      { key: 'pm10' as const, value: 18, unit: 'µg/m³' },
      { key: 'o3' as const, value: 76, unit: 'µg/m³' },
    ],
  };
  const singapore = { ...lhasa, aqi: 18, primary: 'PM10' };
  assert.equal(withPrimaryPollutant(lhasa)?.primary, null);
  assert.equal(withPrimaryPollutant(singapore)?.primary, null);
  assert.equal(withPrimaryPollutant({ ...lhasa, aqi: 24, primary: 'O₃' })?.primary, null);
});

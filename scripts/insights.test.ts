import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildSmartInsights, type InsightInput } from '../apps/mobile/src/lib/insights.js';

const base: InsightInput = {
  now: new Date('2026-12-22T02:00:00Z'), timezone: 'Asia/Shanghai', minTemp: 10, maxTemp: 17,
  nextDayPop: 0.6, nextDayMin: 12, nextDayMax: 18, nextDayText: '小雨', peakPop: 0.6, peakLabel: '明日 08:00', aqi: 36, uvIndex: 1,
};

test('临近高概率降水优先于普通温度信息，三类卡片始终完整', () => {
  const items = buildSmartInsights(base);
  assert.equal(items.length, 3);
  assert.equal(items[0]?.id, 'rain');
  assert.deepEqual(new Set(items.map((item) => item.eyebrow)), new Set(['今日气温', '明日有雨', '天气提醒']));
});

test('正式预警拥有最高优先级，白天强紫外线优先于普通提醒', () => {
  assert.equal(buildSmartInsights({ ...base, alertTitle: '暴雨黄色预警' })[0]?.action, 'alert');
  const uv = buildSmartInsights({ ...base, nextDayPop: 0, peakPop: 0, uvIndex: 8 });
  assert.equal(uv[0]?.id, 'reminder');
  assert.match(uv[0]?.title ?? '', /紫外线/);
});

test('缺测降水与紫外线保持缺测，不生成零概率或强紫外线提醒', () => {
  const items = buildSmartInsights({ ...base, nextDayPop: undefined, peakPop: undefined, uvIndex: undefined });
  assert.equal(items.find((item) => item.id === 'rain')?.title, '降水概率暂缺');
  assert.equal(items.find((item) => item.id === 'rain')?.eyebrow, '降水趋势');
  assert.equal(items.find((item) => item.id === 'reminder')?.title, '当前没有需要立即处理的提醒');
});

test('明日降水标签跟随真实概率，零概率不显示明日有雨', () => {
  const rainLabel = (nextDayPop: number, peakPop = 0) => buildSmartInsights({ ...base, nextDayPop, peakPop, nextDayText: '阴' }).find((item) => item.id === 'rain')?.eyebrow;
  assert.equal(rainLabel(0), '明日暂无降水');
  assert.equal(rainLabel(0.2), '明日可能降水');
  assert.equal(rainLabel(0.6), '明日有雨');
  assert.equal(buildSmartInsights({ ...base, nextDayPop: undefined, peakPop: 0 }).find((item) => item.id === 'rain')?.eyebrow, '明日暂无降水');
});

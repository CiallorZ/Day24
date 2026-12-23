import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildHeroLine, buildSmartInsights, uvGuidance, type InsightInput } from '../apps/mobile/src/lib/insights.js';

const base: InsightInput = {
  now: new Date('2026-12-22T02:00:00Z'), timezone: 'Asia/Shanghai', minTemp: 10, maxTemp: 17,
  nextDayPop: 0.6, nextDayMin: 12, nextDayMax: 18, nextDayText: '小雨', peakPop: 0.6, peakLabel: '明日 08:00', aqi: 36, uvIndex: 1,
};

const hoursFrom = (start: string, values: number[]) => values.map((pop, index) => ({
  at: new Date(new Date(start).getTime() + index * 3_600_000).toISOString(), pop, temperature: 14,
}));

test('临近高概率降水优先于普通温度信息，通勤时段之外保持三类卡片', () => {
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

test('上班前按未来 6 小时降水给出带伞建议，标题只列物品、原因放在副行', () => {
  const items = buildSmartInsights({
    ...base, now: new Date('2026-12-22T23:10:00Z'), nextDayPop: 0.1, peakPop: 0.1,
    upcoming: hoursFrom('2026-12-22T23:00:00Z', [0.1, 0.2, 0.4, 0.8, 0.3, 0.1]),
  });
  const commute = items.find((item) => item.id === 'commute');
  assert.equal(commute?.eyebrow, '上班前');
  assert.equal(commute?.title, '出门带上：雨伞');
  assert.match(commute?.detail ?? '', /未来 6 小时降水概率 80%/);
  assert.ok(items.indexOf(commute!) < items.indexOf(items.find((item) => item.id === 'temperature')!));
});

test('下班前按晚间降温给出添衣建议，白天没有紫外线时不再提示防晒', () => {
  const upcoming = hoursFrom('2026-12-23T09:00:00Z', [0, 0, 0, 0, 0, 0]).map((hour, index) => ({ ...hour, temperature: 18 - index }));
  const commute = buildSmartInsights({ ...base, now: new Date('2026-12-23T09:20:00Z'), nextDayPop: 0, peakPop: 0, upcoming }).find((item) => item.id === 'commute');
  assert.equal(commute?.eyebrow, '下班前');
  assert.equal(commute?.title, '出门带上：外套');
  assert.match(commute?.detail ?? '', /晚间降至 13°/);
  assert.doesNotMatch(commute?.detail ?? '', /防晒/);
});

test('通勤建议不编造：无异常时不出现，降水或紫外线缺测时不提示', () => {
  const calm = buildSmartInsights({ ...base, now: new Date('2026-12-22T23:10:00Z'), upcoming: hoursFrom('2026-12-22T23:00:00Z', [0, 0, 0, 0, 0, 0]) });
  assert.equal(calm.some((item) => item.id === 'commute'), false);
  const missing = buildSmartInsights({ ...base, now: new Date('2026-12-22T23:10:00Z'), uvIndex: undefined, upcoming: hoursFrom('2026-12-22T23:00:00Z', [0.2, undefined]) });
  assert.equal(missing.some((item) => item.id === 'commute'), false);
});

test('干燥时补充保湿建议，强紫外线使用防晒提示', () => {
  const dry = buildSmartInsights({ ...base, now: new Date('2026-12-22T23:10:00Z'), humidity: 0.2, upcoming: hoursFrom('2026-12-22T23:00:00Z', [0, 0, 0, 0, 0, 0]) }).find((item) => item.id === 'commute');
  assert.equal(dry?.title, '出门带上：保湿');
  const sunny = buildSmartInsights({ ...base, now: new Date('2026-12-22T23:10:00Z'), upcoming: hoursFrom('2026-12-22T23:00:00Z', [0, 0, 0, 0, 0, 0]).map((hour) => ({ ...hour, uvIndex: 9 })) }).find((item) => item.id === 'commute');
  assert.equal(sunny?.title, '出门带上：防晒');
  assert.match(sunny?.detail ?? '', /紫外线很强/);
});

test('紫外线分档给出对应防护建议', () => {
  assert.equal(uvGuidance(0).level, '低');
  assert.equal(uvGuidance(2.9).level, '低');
  assert.equal(uvGuidance(3).level, '中等');
  assert.equal(uvGuidance(5.9).level, '中等');
  assert.equal(uvGuidance(6).level, '高');
  assert.equal(uvGuidance(7.9).level, '高');
  assert.equal(uvGuidance(8).level, '很强');
  assert.equal(uvGuidance(10.9).level, '很强');
  assert.equal(uvGuidance(11).level, '极高');
  assert.match(uvGuidance(7).advice, /SPF 30\+/);
  assert.match(uvGuidance(1).advice, /无需特别防护/);
});

const heroBase = {
  now: new Date('2026-12-22T02:00:00Z'), timezone: 'Asia/Shanghai',
  feelsLike: 11, temperature: 12, minTemp: 9, maxTemp: 16,
};

test('温度下方一句话优先讲降水，其次讲温差，不再堆叠体感、湿度和日落', () => {
  const rain = buildHeroLine({ ...heroBase, summary: '北京，晴，今天傍晚18点钟后转多云', upcoming: hoursFrom('2026-12-22T02:00:00Z', [0.2, 0.6, 0.7, 0.1, 0, 0]) });
  assert.equal(rain.text, '未来 6 小时有降水');
  assert.match(rain.detail ?? '', /12:00 前后概率 70%/);
  const spread = buildHeroLine({ ...heroBase, minTemp: 2, maxTemp: 17 });
  assert.equal(spread.text, '今天昼夜温差大');
  assert.equal(spread.detail, undefined);
});

test('数据源要点去掉重复信息和冗余措辞并限制在一行内', () => {
  const summary = buildHeroLine({ ...heroBase, summary: '北京，晴，今天傍晚18点钟后转多云，其后晴。', placeName: '北京', conditionText: '晴' });
  assert.equal(summary.text, '18点后转多云');
  assert.equal(summary.detail, undefined);
  const long = buildHeroLine({ ...heroBase, summary: '北京，' + '多云转阴'.repeat(6) });
  assert.ok((long.text ?? '').length <= 18);
  assert.match(long.text ?? '', /…$/);
  const withoutPlace = buildHeroLine({ ...heroBase, summary: '午后转雷阵雨，17点前后最强', placeName: '北京', conditionText: '晴' });
  assert.equal(withoutPlace.text, '午后转雷阵雨，17点前后最强');
});

test('没有数据源要点时按体感与实际温度的差异描述，不显示暂缺', () => {
  assert.deepEqual(buildHeroLine({ ...heroBase, feelsLike: 7 }), { text: '体感比实际更冷', detail: '体感 7°' });
  assert.deepEqual(buildHeroLine({ ...heroBase, feelsLike: 16 }), { text: '体感比实际更热', detail: '体感 16°' });
  assert.deepEqual(buildHeroLine(heroBase), { text: '天气平稳' });
  const missing = buildHeroLine({ ...heroBase, upcoming: [{ at: heroBase.now.toISOString(), pop: undefined }] });
  assert.equal(missing.text, '天气平稳');
});

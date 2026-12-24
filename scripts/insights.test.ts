import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildHeroLine, buildSmartInsights, buildUvPlan, quietAirSuggestion, tidyNarrative, uvGuidance, type InsightInput } from '../apps/mobile/src/lib/insights.js';

const base: InsightInput = {
  now: new Date('2026-12-22T02:00:00Z'), timezone: 'Asia/Shanghai', minTemp: 10, maxTemp: 17,
  nextDayPop: 0.6, nextDayMin: 12, nextDayMax: 18, nextDayText: '小雨', peakPop: 0.6, uvIndex: 1,
};

const hoursFrom = (start: string, values: number[]) => values.map((pop, index) => ({
  at: new Date(new Date(start).getTime() + index * 3_600_000).toISOString(), pop, temperature: 14,
}));

test('明日高概率降水只生成一张带伞卡，不再复制气温与天气提醒', () => {
  const items = buildSmartInsights(base);
  assert.equal(items.length, 1);
  assert.equal(items[0]?.id, 'rain');
  assert.equal(items[0]?.eyebrow, '明日有雨');
  assert.match(items[0]?.title ?? '', /伞/);
  assert.match(items[0]?.detail ?? '', /60%/);
});

test('紫外线不进入轮播；空气建议只在 AQI≥100 时出现一句', () => {
  const items = buildSmartInsights({ ...base, nextDayPop: 0, peakPop: 0, uvIndex: 9 });
  assert.equal(items.length, 0);
  const haze = buildSmartInsights({ ...base, nextDayPop: 0, peakPop: 0, uvIndex: 1, aqi: 113 });
  assert.equal(haze.filter((item) => item.id === 'air').length, 1);
  assert.match(haze.find((item) => item.id === 'air')?.detail ?? '', /口罩|户外|开窗/);
  assert.equal(quietAirSuggestion(113)?.includes('口罩'), true);
  assert.equal(buildSmartInsights({ ...base, nextDayPop: 0, peakPop: 0, aqi: 40 }).some((item) => item.id === 'air'), false);
  assert.equal(quietAirSuggestion(40), null);
});

test('通勤建议按地点时区判断周末，而不是设备时区', () => {
  const upcoming = hoursFrom('2026-12-26T00:00:00Z', [0.1, 0.2, 0.4, 0.8, 0.3, 0.1]);
  const shanghaiSaturdayMorning = buildSmartInsights({
    ...base,
    now: new Date('2026-12-26T00:10:00Z'),
    timezone: 'Asia/Shanghai',
    nextDayPop: 0.1,
    peakPop: 0.1,
    upcoming,
  }).find((item) => item.id === 'commute');
  assert.equal(shanghaiSaturdayMorning?.eyebrow, '出门前');
  assert.match(shanghaiSaturdayMorning?.title ?? '', /出门可以带上/);

  const newYorkFridayEvening = buildSmartInsights({
    ...base,
    now: new Date('2026-12-26T00:10:00Z'),
    timezone: 'America/New_York',
    nextDayPop: 0.1,
    peakPop: 0.1,
    upcoming,
  }).find((item) => item.id === 'commute');
  assert.equal(newYorkFridayEvening?.eyebrow, '下班前');
  assert.equal(newYorkFridayEvening?.title, '出门带上：雨伞');
});

test('缺测降水不生成零概率或明日无雨卡', () => {
  const items = buildSmartInsights({ ...base, nextDayPop: undefined, peakPop: undefined, uvIndex: undefined });
  assert.equal(items.length, 0);
});

test('只有真正需要带伞时才出现降水卡', () => {
  const has = (nextDayPop: number, peakPop = 0) => buildSmartInsights({ ...base, nextDayPop, peakPop }).some((item) => item.id === 'rain');
  assert.equal(has(0.6), true);
  assert.equal(has(0.2), false);
  assert.equal(has(0), false);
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
  assert.equal(items.indexOf(commute!), 0);
  assert.equal(items.some((item) => item.id === 'rain'), false);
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

test('紫外线分档给出有温度、能照做的防护建议', () => {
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
  assert.match(uvGuidance(1).advice, /放心出门/);
});

const heroBase = { feelsLike: 11, temperature: 12 };

test('温度下方只讲此刻，未来准备交给关注卡，同一屏不重复提醒', () => {
  const narrative = buildHeroLine({
    ...heroBase,
    summary: '北京，晴，今天傍晚18点钟后转多云',
    placeName: '北京',
    conditionText: '晴',
  });
  assert.equal(narrative.text, '18点后转多云');
  assert.doesNotMatch(narrative.text, /伞|外套|带伞/);
  assert.equal(buildHeroLine(heroBase).text, '天气平稳，按自己的节奏出门就好');
});

test('数据源要点去掉重复信息和冗余措辞并限制在一行内', () => {
  const summary = buildHeroLine({ ...heroBase, summary: '北京，晴，今天傍晚18点钟后转多云，其后晴。', placeName: '北京', conditionText: '晴' });
  assert.equal(summary.text, '18点后转多云');
  assert.equal(summary.detail, '体感 11°');
  const long = buildHeroLine({ ...heroBase, summary: '北京，' + '多云转阴'.repeat(6) });
  assert.ok((long.text ?? '').length <= 18);
  assert.match(long.text ?? '', /…$/);
  const withoutPlace = buildHeroLine({ ...heroBase, summary: '午后转雷阵雨，17点前后最强', placeName: '北京', conditionText: '晴' });
  assert.equal(withoutPlace.text, '午后转雷阵雨，17点前后最强');
});

test('真实长句只保留带时间的变化，当前现象不与摘要重复', () => {
  assert.equal(tidyNarrative('多云，云渐少，今天晚上23点后转至晴', undefined, '少云'), '23点后转晴');
  assert.equal(tidyNarrative('多云', undefined, '多云'), undefined);
});

test('没有数据源要点时按体感与实际温度的差异描述，不显示暂缺', () => {
  assert.deepEqual(buildHeroLine({ ...heroBase, feelsLike: 7 }), { text: '体感比温度低一些，出门多穿一点', detail: '体感 7°' });
  assert.deepEqual(buildHeroLine({ ...heroBase, feelsLike: 16 }), { text: '体感比温度高一点，穿轻薄些更舒服', detail: '体感 16°' });
  assert.deepEqual(buildHeroLine(heroBase), { text: '天气平稳，按自己的节奏出门就好', detail: '体感 11°' });
});

test('主温度下方始终显示体感与风向风速', () => {
  assert.equal(buildHeroLine({ ...heroBase, windCompass: '南', windScale: 3 }).detail, '体感 11° · 南风 3 级');
});

test('日落后规划明日紫外线，明日缺测时明确回退今日最高', () => {
  const evening = buildUvPlan({
    now: new Date('2026-12-22T12:30:00Z'),
    timezone: 'Asia/Shanghai',
    sunrise: '06:30',
    sunset: '17:30',
    current: 0,
    todayMax: 7,
    tomorrowMax: 9,
  });
  assert.equal(evening.phase, 'afterSunset');
  assert.equal(evening.source, 'tomorrowMax');
  assert.equal(evening.value, 9);
  assert.equal(evening.label, '明日最高');
  assert.equal(evening.stampLabel, '明日紫外线');
  assert.equal(evening.fallback, false);

  const fallback = buildUvPlan({
    now: new Date('2026-12-22T12:30:00Z'),
    timezone: 'Asia/Shanghai',
    sunrise: '06:30',
    sunset: '17:30',
    current: 0,
    todayMax: 7,
  });
  assert.equal(fallback.source, 'todayMax');
  assert.equal(fallback.value, 7);
  assert.equal(fallback.fallback, true);
  assert.match(fallback.note ?? '', /先按今天的最高值/);
});

test('日出前仍看今日最高，不把今天误标成明日', () => {
  const dawn = buildUvPlan({
    now: new Date('2026-12-21T21:30:00Z'),
    timezone: 'Asia/Shanghai',
    sunrise: '06:30',
    sunset: '17:30',
    current: 0,
    todayMax: 6,
    tomorrowMax: 9,
  });
  assert.equal(dawn.phase, 'beforeSunrise');
  assert.equal(dawn.source, 'todayMax');
  assert.equal(dawn.value, 6);
  assert.equal(dawn.label, '今日最高');
  assert.equal(dawn.stampLabel, '今日紫外线');
  assert.match(dawn.note ?? '', /天还没亮/);
});

test('紫外线主值与弹层共用来源，全部缺测时不伪造数值', () => {
  const daylight = buildUvPlan({
    now: new Date('2026-12-22T04:00:00Z'),
    timezone: 'Asia/Shanghai',
    sunrise: '06:30',
    sunset: '17:30',
    current: 3,
    todayMax: 8,
  });
  assert.equal(daylight.source, 'todayMax');
  assert.equal(daylight.value, 8);
  assert.equal(daylight.stampLabel, '今日紫外线');

  const missing = buildUvPlan({
    now: new Date('2026-12-22T04:00:00Z'),
    timezone: 'Asia/Shanghai',
    sunrise: '06:30',
    sunset: '17:30',
  });
  assert.equal(missing.value, undefined);
  assert.equal(missing.source, undefined);
  assert.equal(missing.fallback, false);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mockProvider } from '../apps/mobile/src/data/providers/mock.js';
import { alertGuidance, alertLevelText } from '../apps/mobile/src/lib/alertGuidance.js';
import { sunDetail } from '../apps/mobile/src/lib/sunDetail.js';
import { averageDailyPrecipitation } from '../apps/mobile/src/lib/weatherMetrics.js';
import { formatDateTime } from '../apps/mobile/src/lib/format.js';
import { upcomingSunrises } from '../apps/mobile/src/lib/sunriseReminders.js';

const request = {
  place: { id: 'bj', name: '北京', lat: 39.9042, lon: 116.4074, tz: 'Asia/Shanghai' },
  hours: 48, days: 7, units: 'metric' as const, aqiScale: 'cn' as const,
};

test('日出前、日照中、日落后使用正确的剩余时间和语境', async () => {
  const data = await mockProvider.getScreen(request);
  data.updatedAt = '2026-12-22T00:00:00+08:00';
  Object.assign(data.days[1]!, { date: '2026-12-23', sunrise: '06:31', sunset: '17:31' });
  Object.assign(data.sun, { sunrise: '06:30', sunset: '17:30', dayLengthMinutes: 660, polar: 'none' });
  const before = sunDetail(new Date('2026-12-22T00:00:00+08:00'), data);
  const during = sunDetail(new Date('2026-12-22T12:00:00+08:00'), data);
  const after = sunDetail(new Date('2026-12-22T23:00:00+08:00'), data);
  assert.equal(before?.phase, 'beforeSunrise');
  assert.ok(before!.remainMinutes > 0 && before!.remainMinutes <= 12 * 60);
  assert.equal(during?.phase, 'daylight');
  assert.equal(sunDetail(new Date('2026-12-22T12:00:30+08:00'), data)?.remainMinutes, 329);
  assert.ok(during!.remainMinutes > 0 && during!.remainMinutes <= data.sun.dayLengthMinutes);
  assert.equal(after?.phase, 'afterSunset');
  assert.match(after!.statement, /^明日 \d{2}:\d{2} 日出$/);
  assert.ok(after!.remainMinutes > 0 && after!.remainMinutes <= 12 * 60);
});

test('极昼极夜不进入剩余分钟计算', async () => {
  const data = await mockProvider.getScreen(request);
  data.sun.polar = 'polarNight';
  assert.equal(sunDetail(new Date(), data), null);
});

test('逐日降水量按天求平均，空数据返回 null', () => {
  assert.equal(averageDailyPrecipitation([{ precipMm: 2 }, { precipMm: 5 }]), 3.5);
  assert.equal(averageDailyPrecipitation([]), null);
});

test('预警等级和三级行动建议保持可辨识且不伪造级别', () => {
  assert.equal(alertLevelText('unknown'), '未分级');
  assert.match(alertGuidance('暴雨', 'orange')[0], /留在室内/);
  assert.match(alertGuidance('雷电', 'yellow')[0], /听到雷声/);
  assert.match(alertGuidance('高温', 'blue')[0], /遮阳|补水/);
});

test('预警发布时间包含城市当地日期和时刻', () => {
  assert.equal(formatDateTime('2026-12-21T23:00:00Z', 'Asia/Shanghai'), '2026-12-22 07:00');
});

test('日出提醒生成未来 14 个递增时刻并覆盖不同时区', () => {
  const now = new Date('2026-12-22T12:00:00Z');
  for (const place of [{ lat: 39.9042, lon: 116.4074 }, { lat: 34.0522, lon: -118.2437 }]) {
    const dates = upcomingSunrises(now, place);
    assert.equal(dates.length, 14);
    assert.ok(dates.every((date, index) => date.getTime() > now.getTime() && (index === 0 || date.getTime() > dates[index - 1]!.getTime())));
    assert.ok(dates[0]!.getTime() - now.getTime() < 24 * 60 * 60 * 1000);
  }
});

test('极夜期间不生成虚假的日出提醒', () => {
  assert.deepEqual(upcomingSunrises(new Date('2026-12-21T12:00:00Z'), { lat: 78.22, lon: 15.65 }), []);
});

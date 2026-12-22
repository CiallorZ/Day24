/**
 * 太阳算法的验收线：日出日落对得上天文台，极昼/极夜不崩。
 * 容差取 ±6 分钟 —— 简化算法（不含大气折射精细项）的合理误差，够 UI 用。
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sunTimes, solarPosition, daylightLeft, sunriseAt } from './index.js';

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};
const near = (actual: string, expected: string, toleranceMinutes = 6, label = '') => {
  const diff = Math.abs(toMinutes(actual) - toMinutes(expected));
  assert.ok(diff <= toleranceMinutes, `${label} ${actual} 应接近 ${expected}（差 ${diff} 分钟）`);
};

test('新加坡 2026-12-20：日出 06:58 / 日落 19:03', () => {
  const at = new Date('2026-12-20T04:00:00Z'); // 新加坡 12:00
  const r = sunTimes(at, 1.3521, 103.8198, 'Asia/Singapore');
  near(r.sunrise, '06:58', 6, '日出');
  near(r.sunset, '19:03', 6, '日落');
  near(r.solarNoon, '13:00', 6, '太阳正午');
  assert.equal(r.polar, 'none');
  assert.ok(r.dayLengthMinutes > 700 && r.dayLengthMinutes < 740, `昼长 ${r.dayLengthMinutes} 应约 12 小时`);
  assert.ok(r.progress > 0.4 && r.progress < 0.6, `正午 progress=${r.progress}`);
});

test('新加坡全年昼长都在 11.5–12.5 小时之间', () => {
  for (const month of [1, 3, 6, 9, 12]) {
    const at = new Date(Date.UTC(2026, month - 1, 15, 4, 0, 0));
    const r = sunTimes(at, 1.3521, 103.8198, 'Asia/Singapore');
    assert.ok(
      r.dayLengthMinutes > 690 && r.dayLengthMinutes < 750,
      `${month} 月昼长 ${r.dayLengthMinutes} 超出赤道附近应有的范围`
    );
  }
});

test('日出绝对时刻与页面使用的地方时一致', () => {
  const at = new Date('2026-12-20T04:00:00Z');
  const sunrise = sunriseAt(at, 1.3521, 103.8198);
  assert.ok(sunrise);
  assert.equal(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Singapore' }).format(sunrise), sunTimes(at, 1.3521, 103.8198, 'Asia/Singapore').sunrise);
});

test('香港冬至：日出约 07:00', () => {
  const r = sunTimes(new Date('2026-12-21T04:00:00Z'), 22.3193, 114.1694, 'Asia/Hong_Kong');
  near(r.sunrise, '07:01', 8, '香港日出');
  assert.ok(r.dayLengthMinutes < 11 * 60, '北半球冬至昼短');
});

test('北极圈 6 月极昼、12 月极夜', () => {
  const jun = sunTimes(new Date('2026-06-21T12:00:00Z'), 78.22, 15.65, 'Arctic/Longyearbyen');
  assert.equal(jun.polar, 'midnightSun');
  assert.equal(jun.dayLengthMinutes, 1440);

  const dec = sunTimes(new Date('2026-12-21T12:00:00Z'), 78.22, 15.65, 'Arctic/Longyearbyen');
  assert.equal(dec.polar, 'polarNight');
  assert.equal(dec.dayLengthMinutes, 0);
});

test('黄金时刻在日出之后、日落之前', () => {
  const r = sunTimes(new Date('2026-12-20T04:00:00Z'), 1.3521, 103.8198, 'Asia/Singapore');
  assert.ok(toMinutes(r.goldenHour) > toMinutes(r.sunrise));
  assert.ok(toMinutes(r.blueHour) > toMinutes(r.sunset));
  assert.ok(toMinutes(r.solarNoon) > toMinutes(r.sunrise) && toMinutes(r.solarNoon) < toMinutes(r.sunset));
});

test('太阳高度角：正午为正、午夜为负，方位角在南侧', () => {
  const noon = solarPosition(new Date('2026-12-20T05:00:00Z'), 1.3521, 103.8198); // 13:00 SGT
  const midnight = solarPosition(new Date('2026-12-20T17:00:00Z'), 1.3521, 103.8198); // 次日 01:00
  assert.ok(noon.altitude > 55 && noon.altitude < 72, `正午高度角 ${noon.altitude}`);
  assert.ok(midnight.altitude < 0, `午夜高度角 ${midnight.altitude}`);
  assert.ok(noon.azimuth > 140 && noon.azimuth < 220, `正午方位角 ${noon.azimuth}`);
});

test('剩余日照在白天为正，日落后为 0', () => {
  const left = daylightLeft(new Date('2026-12-20T06:00:00Z'), 1.3521, 103.8198); // 新加坡 14:00，日落 19:03
  assert.ok(left > 290 && left < 320, `剩余日照 ${left} 应约 303 分钟`);
  assert.equal(daylightLeft(new Date('2026-12-20T14:00:00Z'), 1.3521, 103.8198), 0);
});

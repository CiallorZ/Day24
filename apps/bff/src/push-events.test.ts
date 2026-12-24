import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ScreenBundle, type Alert } from '@day24/contract';
import {
  PUSH_RAIN_POLICY,
  alertLevelRank,
  isQuietHours,
  localDateAndMinutes,
  planPushNotifications,
  type PushState,
  type PushSubscriptionRecord,
} from './push-events.js';

const baseBundle = ScreenBundle.parse({
  place: { name: '北京', tz: 'Asia/Shanghai', lat: 39.9, lon: 116.41 },
  units: 'metric',
  current: {
    observedAt: '2026-12-23T02:00:00.000Z',
    condition: 'cloudy',
    text: '多云',
    temperature: 8,
    feelsLike: 6,
    humidity: 0.5,
    wind: { speed: 10, scale: 2, degree: 90, compass: '东' },
    precip: { mmPerHour: 0, type: 'none' },
  },
  hours: [],
  days: [],
  air: null,
  alerts: [],
  sun: {
    sunrise: '07:30',
    solarNoon: '12:10',
    sunset: '16:50',
    goldenHour: '16:00',
    blueHour: '17:10',
    dayLengthMinutes: 560,
    polar: 'none',
  },
  updatedAt: '2026-12-23T02:00:00.000Z',
  attribution: { text: '测试数据', url: 'https://example.com' },
});

const subscription: PushSubscriptionRecord = {
  token: 'ExponentPushToken[test-token-1234567890]',
  platform: 'android',
  place: { id: 'beijing', name: '北京', lat: 39.9, lon: 116.41, tz: 'Asia/Shanghai' },
  preferences: { rain: true, alerts: true },
  createdAt: '2026-12-23T00:00:00.000Z',
  updatedAt: '2026-12-23T00:00:00.000Z',
};

const atShanghai = (localTime: string) => new Date(localTime);

function forecast(startIndex: number, duration = 25): number[] {
  return Array.from({ length: 120 }, (_, index) => index >= startIndex && index < startIndex + duration ? 0.5 : 0);
}

function bundleWith(input: { alerts?: Alert[]; precipitation?: number[]; stepMinutes?: number } = {}): ScreenBundle {
  const precipitation = input.precipitation ?? Array(120).fill(0);
  return ScreenBundle.parse({
    ...baseBundle,
    alerts: input.alerts ?? [],
    insights: {
      lifeIndices: [],
      airTrend: [],
      minutely: {
        precipitation,
        probability: [],
        accumulation: [],
        ...(input.stepMinutes === undefined ? {} : { stepMinutes: input.stepMinutes }),
      },
      coverage: {
        hourlyCount: 0,
        dailyCount: 0,
        minutelyAvailable: true,
        alertsAvailable: true,
      },
    },
  });
}

function alert(overrides: Partial<Alert> = {}): Alert {
  return {
    id: 'alarm-1',
    title: '暴雨黄色预警',
    level: 'yellow',
    type: '暴雨',
    issuedAt: '2026-12-23T01:00:00.000Z',
    expiresAt: '2026-12-24T12:00:00.000Z',
    source: '北京市气象台',
    description: '预计未来六小时有强降水。',
    ...overrides,
  };
}

test('静默时段边界与地点当地日期换算正确', () => {
  assert.equal(isQuietHours(22 * 60 + 29), false);
  assert.equal(isQuietHours(22 * 60 + 30), true);
  assert.equal(isQuietHours(23 * 60 + 59), true);
  assert.equal(isQuietHours(0), true);
  assert.equal(isQuietHours(6 * 60 + 59), true);
  assert.equal(isQuietHours(7 * 60), false);
  assert.deepEqual(localDateAndMinutes(new Date('2026-12-23T15:30:00.000Z'), 'Asia/Shanghai'), {
    date: '2026-12-23',
    minutes: 23 * 60 + 30,
  });
  assert.deepEqual(localDateAndMinutes(new Date('2026-12-23T23:30:00.000Z'), 'Asia/Shanghai'), {
    date: '2026-12-24',
    minutes: 7 * 60 + 30,
  });
  assert.equal(alertLevelRank('red'), 4);
  assert.equal(alertLevelRank('unknown'), 0);
});

test('未来 15 分钟内持续降雨时提前提醒，并抑制连续扫描重复推送', () => {
  const now = atShanghai('2026-12-23T10:00:00+08:00');
  const bundle = bundleWith({ precipitation: forecast(5, 25) });
  const first = planPushNotifications({ subscription, bundle, now });

  assert.equal(first.messages.length, 1);
  assert.equal(first.messages[0]!.kind, 'rain_start');
  assert.equal(first.messages[0]!.title, '5 分钟后开始下雨');
  assert.match(first.messages[0]!.body, /北京预计约 5 分钟后开始下小雨，预计持续约 25 分钟/);
  assert.match(first.messages[0]!.body, /— 廿四时 · 不打扰的天气$/);
  assert.equal(first.messages[0]!.data.url, 'day24://hourly');
  assert.equal(first.messages[0]!.channelId, 'day24_rain');
  assert.equal(first.state.rain.phase, 'dry');
  assert.equal(first.state.rain.startNotifiedAt, now.getTime());
  assert.ok(first.state.rain.suppressStartUntil);
  assert.equal(first.state.sentToday, 1);

  const second = planPushNotifications({
    subscription,
    bundle,
    state: first.state,
    now: new Date(now.getTime() + 60_000),
  });
  assert.equal(second.messages.length, 0);
  assert.equal(second.state.sentToday, 1);
});

test('不足 5 分钟的短暂阵雨与不足 10 分钟的短暂放晴都不会误报', () => {
  const now = atShanghai('2026-12-23T10:00:00+08:00');
  const briefShower = planPushNotifications({
    subscription,
    bundle: bundleWith({ precipitation: forecast(5, 4) }),
    now,
  });
  assert.equal(briefShower.messages.length, 0);

  const briefGap = Array.from({ length: 120 }, (_, index) => index < 12 || index >= 21 ? 0.5 : 0);
  const stillRaining = planPushNotifications({
    subscription,
    bundle: bundleWith({ precipitation: briefGap }),
    state: {
      placeId: subscription.place.id,
      day: '2026-12-23',
      sentToday: 1,
      recent: [],
      rain: { phase: 'rain', startNotifiedAt: now.getTime() - 20 * 60_000 },
      alerts: {},
    },
    now,
  });
  assert.equal(stillRaining.messages.length, 0);
  assert.equal(stillRaining.state.rain.phase, 'rain');
});

test('独立开关只生成已开启的类型', () => {
  const now = atShanghai('2026-12-23T10:00:00+08:00');
  const bundle = bundleWith({ alerts: [alert()], precipitation: forecast(5, 25) });

  const rainOnly = planPushNotifications({
    subscription: { ...subscription, preferences: { rain: true, alerts: false } },
    bundle,
    now,
  });
  assert.deepEqual(rainOnly.messages.map((message) => message.kind), ['rain_start']);

  const alertsOnly = planPushNotifications({
    subscription: { ...subscription, preferences: { rain: false, alerts: true } },
    bundle,
    now,
  });
  assert.deepEqual(alertsOnly.messages.map((message) => message.kind), ['alert']);

  const none = planPushNotifications({
    subscription: { ...subscription, preferences: { rain: false, alerts: false } },
    bundle,
    now,
  });
  assert.equal(none.messages.length, 0);
});

test('预提醒后真正下雨不重复提醒，停雨前与停雨各只提醒一次', () => {
  const preStart = planPushNotifications({
    subscription,
    bundle: bundleWith({ precipitation: forecast(5, 25) }),
    now: atShanghai('2026-12-23T10:00:00+08:00'),
  });
  const raining = planPushNotifications({
    subscription,
    bundle: bundleWith({ precipitation: forecast(0, 30) }),
    state: preStart.state,
    now: atShanghai('2026-12-23T10:06:00+08:00'),
  });
  assert.equal(raining.messages.length, 0);
  assert.equal(raining.state.rain.phase, 'rain');
  assert.equal(raining.state.rain.suppressStartUntil, undefined);

  const stoppingSoon = planPushNotifications({
    subscription,
    bundle: bundleWith({ precipitation: Array.from({ length: 120 }, (_, index) => index < 10 ? 0.5 : 0) }),
    state: raining.state,
    now: atShanghai('2026-12-23T10:10:00+08:00'),
  });
  assert.equal(stoppingSoon.messages.length, 1);
  assert.equal(stoppingSoon.messages[0]!.kind, 'rain_stop');
  assert.equal(stoppingSoon.messages[0]!.title, '雨快停了');
  assert.match(stoppingSoon.messages[0]!.body, /预计约 10 分钟后会停/);
  assert.equal(stoppingSoon.state.rain.stopNotifiedAt, stoppingSoon.state.rain.startNotifiedAt! + 10 * 60_000);

  const repeated = planPushNotifications({
    subscription,
    bundle: bundleWith({ precipitation: Array.from({ length: 120 }, (_, index) => index < 9 ? 0.5 : 0) }),
    state: stoppingSoon.state,
    now: atShanghai('2026-12-23T10:11:00+08:00'),
  });
  assert.equal(repeated.messages.length, 0);

  const ended = planPushNotifications({
    subscription,
    bundle: bundleWith({ precipitation: Array(120).fill(0) }),
    state: { ...raining.state, rain: { phase: 'rain', startNotifiedAt: raining.state.rain.startNotifiedAt } },
    now: atShanghai('2026-12-23T10:20:00+08:00'),
  });
  assert.equal(ended.messages.length, 1);
  assert.equal(ended.messages[0]!.title, '雨停了');
  assert.equal(ended.state.rain.phase, 'dry');
});

test('静默期不发送降雨，也不写入长时间抑制，静默结束后仍可提醒', () => {
  const quiet = planPushNotifications({
    subscription,
    bundle: bundleWith({ precipitation: forecast(5, 25) }),
    now: new Date('2026-12-23T23:00:00+08:00'),
  });
  assert.equal(quiet.messages.length, 0);
  assert.equal(quiet.state.rain.suppressStartUntil, undefined);
  assert.equal(quiet.state.rain.startNotifiedAt, undefined);
  assert.equal(quiet.state.sentToday, 0);

  const morning = planPushNotifications({
    subscription,
    bundle: bundleWith({ precipitation: forecast(5, 25) }),
    state: quiet.state,
    now: new Date('2026-12-24T07:10:00+08:00'),
  });
  assert.equal(morning.messages.length, 1);
  assert.equal(morning.messages[0]!.kind, 'rain_start');
});

test('同事件预警去重、升级合并、过期忽略，红色预警可绕过静默', () => {
  const now = new Date('2026-12-23T10:00:00+08:00');
  const initial = planPushNotifications({ subscription, bundle: bundleWith({ alerts: [alert()] }), now });
  assert.equal(initial.messages.length, 1);
  assert.equal(initial.messages[0]!.kind, 'alert');
  assert.equal(initial.messages[0]!.title, '暴雨黄色预警');
  assert.equal(initial.messages[0]!.data.url, 'day24://alert/alarm-1');
  assert.match(initial.messages[0]!.body, /北京市气象台 09:00 发布/);

  const duplicate = planPushNotifications({
    subscription,
    bundle: bundleWith({ alerts: [alert()] }),
    state: initial.state,
    now: new Date('2026-12-23T10:05:00+08:00'),
  });
  assert.equal(duplicate.messages.length, 0);

  const upgraded = planPushNotifications({
    subscription,
    bundle: bundleWith({ alerts: [alert({ level: 'orange', title: '暴雨橙色预警' })] }),
    state: duplicate.state,
    now: new Date('2026-12-23T10:05:00+08:00'),
  });
  assert.equal(upgraded.messages.length, 1);
  assert.equal(upgraded.messages[0]!.kind, 'alert_upgrade');
  assert.match(upgraded.messages[0]!.title, /^预警升级：暴雨橙色预警$/);
  assert.match(upgraded.messages[0]!.body, /已升级为橙色预警/);

  const downgraded = planPushNotifications({
    subscription,
    bundle: bundleWith({ alerts: [alert()] }),
    state: upgraded.state,
    now: new Date('2026-12-23T10:15:00+08:00'),
  });
  assert.equal(downgraded.messages.length, 0);

  const expired = planPushNotifications({
    subscription,
    bundle: bundleWith({ alerts: [alert({ id: 'alarm-2', expiresAt: '2026-12-22T00:00:00.000Z' })] }),
    now,
  });
  assert.equal(expired.messages.length, 0);

  const quietYellow = planPushNotifications({
    subscription,
    bundle: bundleWith({ alerts: [alert({ id: 'alarm-3' })] }),
    now: new Date('2026-12-23T23:00:00+08:00'),
  });
  assert.equal(quietYellow.messages.length, 0);
  assert.equal(quietYellow.state.alerts['alarm-3'], undefined);

  const quietRed = planPushNotifications({
    subscription,
    bundle: bundleWith({ alerts: [alert({ id: 'alarm-4', level: 'red', title: '暴雨红色预警' })] }),
    now: new Date('2026-12-23T23:00:00+08:00'),
  });
  assert.equal(quietRed.messages.length, 1);
  assert.equal(quietRed.messages[0]!.kind, 'alert');
});

test('每日预算、同类冷却与多预警并发都不会突破节流', () => {
  const now = new Date('2026-12-23T10:00:00+08:00');
  const day = '2026-12-23';
  const baseState: PushState = {
    placeId: subscription.place.id,
    day,
    sentToday: 0,
    recent: [],
    rain: { phase: 'dry' },
    alerts: {},
  };

  const exhausted = planPushNotifications({
    subscription,
    bundle: bundleWith({ alerts: [alert()], precipitation: forecast(5) }),
    state: { ...baseState, sentToday: 4 },
    now,
  });
  assert.equal(exhausted.messages.length, 0);
  assert.equal(exhausted.state.sentToday, 4);

  const cooling = planPushNotifications({
    subscription,
    bundle: bundleWith({ precipitation: forecast(5) }),
    state: { ...baseState, sentToday: 1, recent: [{ kind: 'rain_start', at: now.getTime() - 10 * 60_000 }] },
    now,
  });
  assert.equal(cooling.messages.length, 0);

  const cooled = planPushNotifications({
    subscription,
    bundle: bundleWith({ precipitation: forecast(5) }),
    state: { ...baseState, sentToday: 1, recent: [{ kind: 'rain_start', at: now.getTime() - 31 * 60_000 }] },
    now,
  });
  assert.equal(cooled.messages.length, 1);

  const twoAlerts = planPushNotifications({
    subscription,
    bundle: bundleWith({
      alerts: [
        alert({ id: 'a-yellow', title: '暴雨黄色预警', level: 'yellow' }),
        alert({ id: 'a-orange', title: '大风橙色预警', level: 'orange', type: '大风' }),
      ],
    }),
    state: baseState,
    now,
  });
  assert.equal(twoAlerts.messages.length, 1);
  assert.equal(twoAlerts.messages[0]!.title, '大风橙色预警');
  assert.equal(twoAlerts.state.alerts['a-orange']?.rank, 3);
  assert.equal(twoAlerts.state.alerts['a-yellow'], undefined);
});

test('损坏的每日计数不会冻结正常推送', () => {
  const now = new Date('2026-12-23T10:00:00+08:00');
  const corrupted: PushState = {
    placeId: subscription.place.id,
    day: '2026-12-23',
    sentToday: Number.NaN,
    recent: [],
    rain: { phase: 'dry' },
    alerts: {},
  };
  const planned = planPushNotifications({
    subscription,
    bundle: bundleWith({ alerts: [alert()] }),
    state: corrupted,
    now,
  });
  assert.equal(planned.messages.length, 1);
  assert.equal(planned.state.sentToday, 1);
});

test('跨过地点当地日期后每日预算重新计算', () => {
  const planned = planPushNotifications({
    subscription,
    bundle: bundleWith({ alerts: [alert()] }),
    state: {
      placeId: subscription.place.id,
      day: '2026-12-22',
      sentToday: 4,
      recent: [],
      rain: { phase: 'dry' },
      alerts: {},
    },
    now: atShanghai('2026-12-23T07:05:00+08:00'),
  });
  assert.equal(planned.messages.length, 1);
  assert.equal(planned.state.day, '2026-12-23');
  assert.equal(planned.state.sentToday, 1);
});

test('雨后短暂放晴至少间隔 15 分钟才再次提示开始下雨', () => {
  const rainingState: PushState = {
    placeId: subscription.place.id,
    day: '2026-12-23',
    sentToday: 1,
    recent: [],
    rain: { phase: 'rain', startNotifiedAt: new Date('2026-12-23T09:45:00+08:00').getTime() },
    alerts: {},
  };
  const ended = planPushNotifications({
    subscription,
    bundle: bundleWith({ precipitation: Array(120).fill(0) }),
    state: rainingState,
    now: new Date('2026-12-23T10:00:00+08:00'),
  });
  assert.equal(ended.messages.length, 1);
  const gapForecast = forecast(1, 30);
  const tooSoon = planPushNotifications({
    subscription,
    bundle: bundleWith({ precipitation: gapForecast }),
    state: ended.state,
    now: new Date('2026-12-23T10:05:00+08:00'),
  });
  assert.equal(tooSoon.messages.length, 0);
  const afterGap = planPushNotifications({
    subscription,
    bundle: bundleWith({ precipitation: gapForecast }),
    state: ended.state,
    now: new Date('2026-12-23T10:16:00+08:00'),
  });
  assert.equal(afterGap.messages.length, 1);
});

test('15 分钟粒度短时降水按步长换算提醒文案与持续时间', () => {
  const now = atShanghai('2026-12-23T10:00:00+08:00');
  const planned = planPushNotifications({
    subscription,
    bundle: bundleWith({ precipitation: [0, 0.8, 0.8, 0.8, 0.8, 0, 0, 0, 0], stepMinutes: 15 }),
    now,
  });
  assert.equal(planned.messages.length, 1);
  assert.equal(planned.messages[0]!.kind, 'rain_start');
  assert.equal(planned.messages[0]!.title, '约 15 分钟后开始下雨');
  assert.match(planned.messages[0]!.body, /北京预计约 15 分钟后开始下小雨，预计持续约 60 分钟/);
  assert.equal(planned.state.rain.startNotifiedAt, now.getTime());
});

test('15 分钟粒度下当前已下雨与雨快停同样按步长判断', () => {
  const now = atShanghai('2026-12-23T10:00:00+08:00');
  const raining = planPushNotifications({
    subscription,
    bundle: bundleWith({ precipitation: [0.8, 0.8, 0, 0, 0, 0, 0, 0, 0], stepMinutes: 15 }),
    now,
  });
  assert.equal(raining.messages.length, 1);
  assert.equal(raining.messages[0]!.title, '开始下雨了');
  assert.match(raining.messages[0]!.body, /预计持续约 30 分钟/);

  const stopping = planPushNotifications({
    subscription,
    bundle: bundleWith({ precipitation: [0.8, 0, 0, 0, 0, 0, 0, 0, 0], stepMinutes: 15 }),
    state: {
      placeId: subscription.place.id,
      day: '2026-12-23',
      sentToday: 1,
      recent: [],
      rain: { phase: 'rain', startNotifiedAt: now.getTime() - 20 * 60_000 },
      alerts: {},
    },
    now: new Date(now.getTime() + 15 * 60_000),
  });
  assert.equal(stopping.messages.length, 1);
  assert.equal(stopping.messages[0]!.kind, 'rain_stop');
  assert.equal(stopping.messages[0]!.title, '雨快停了');
  assert.match(stopping.messages[0]!.body, /预计约 15 分钟后会停/);
});

test('短时降水序列过短或覆盖不足半小时时不做降雨推断', () => {
  const now = atShanghai('2026-12-23T10:00:00+08:00');
  const short = planPushNotifications({
    subscription,
    bundle: bundleWith({ precipitation: [0.8, 0.8, 0.8], stepMinutes: 15 }),
    now,
  });
  assert.equal(short.messages.length, 0);
  const sparse = planPushNotifications({
    subscription,
    bundle: bundleWith({ precipitation: [0.8, 0.8, 0.8, 0.8], stepMinutes: 5 }),
    now,
  });
  assert.equal(sparse.messages.length, 0);
});

test('降雨推送与当前天气现象共用 0.2 mm/h 阈值', () => {
  assert.equal(PUSH_RAIN_POLICY.thresholdMmH, 0.2);
  const now = atShanghai('2026-12-23T10:00:00+08:00');

  const trace = planPushNotifications({
    subscription,
    bundle: bundleWith({ precipitation: Array(120).fill(0.1) }),
    now,
  });
  assert.equal(trace.messages.length, 0);
  assert.equal(trace.state.rain.phase, 'dry');

  const wet = planPushNotifications({
    subscription,
    bundle: bundleWith({ precipitation: Array(120).fill(0.2) }),
    now,
  });
  assert.equal(wet.messages.length, 1);
  assert.equal(wet.messages[0]!.kind, 'rain_start');
  assert.equal(wet.messages[0]!.title, '开始下雨了');
  assert.equal(wet.state.rain.phase, 'rain');

  const futureTrace = planPushNotifications({
    subscription,
    bundle: bundleWith({ precipitation: [0, ...Array(24).fill(0.1), ...Array(95).fill(0)] }),
    now,
  });
  assert.equal(futureTrace.messages.length, 0);
});

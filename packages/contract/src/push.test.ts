import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PUSH_CHANNELS, PUSH_POLICY, PushSubscribeRequest, PushUnsubscribeRequest, ROUTES } from './index.js';

const valid = {
  token: 'ExponentPushToken[abcdefghijklmnopqrstuv]',
  platform: 'android',
  place: { id: 'bj', name: '北京', lat: 39.9, lon: 116.41, tz: 'Asia/Shanghai' },
  preferences: { rain: true, alerts: true },
};

test('推送订阅接受 Expo 令牌，也接受统一推送联盟的设备标识', () => {
  const parsed = PushSubscribeRequest.parse(valid);
  assert.equal(parsed.place.name, '北京');
  assert.equal(parsed.preferences.rain, true);
  assert.equal(PushSubscribeRequest.safeParse({ ...valid, token: 'not-a-token' }).success, false);
  assert.equal(PushSubscribeRequest.safeParse({ ...valid, place: { ...valid.place, tz: 'Mars/Olympus' } }).success, false);
  assert.equal(PushSubscribeRequest.safeParse({ ...valid, platform: 'web' }).success, false);
  const cid = PushSubscribeRequest.parse({ ...valid, token: 'cid1234567890abcd', channel: 'upa' });
  assert.equal(cid.channel, 'upa');
  assert.equal(PushSubscribeRequest.safeParse({ ...valid, token: valid.token, channel: 'upa' }).success, false);
  assert.equal(PushSubscribeRequest.safeParse({ ...valid, token: 'cid1234567890abcd', channel: 'expo' }).success, false);
});

test('推送退订与通道、节流常量保持稳定', () => {
  assert.equal(PushUnsubscribeRequest.safeParse({ token: valid.token }).success, true);
  assert.deepEqual(PUSH_CHANNELS, { rain: 'day24_rain', alerts: 'day24_alerts' });
  assert.equal(PUSH_POLICY.dailyBudget, 4);
  assert.equal(PUSH_POLICY.quietStart, '22:30');
  assert.equal(PUSH_POLICY.quietEnd, '07:00');
  assert.equal(ROUTES.pushSubscribe, '/v1/push/subscribe');
  assert.equal(ROUTES.pushUnsubscribe, '/v1/push/unsubscribe');
  assert.equal(ROUTES.pushRun, '/v1/push/run');
});

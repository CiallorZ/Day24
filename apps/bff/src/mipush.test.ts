import test from 'node:test';
import assert from 'node:assert/strict';
import { sendMiPush } from './mipush.js';
import type { Env } from './types.js';
import type { PushMessageDraft } from './push-events.js';

const draft = {
  channelId: 'day24_rain', title: '降雨提醒', body: '预计稍后有雨', ttl: 900,
  data: { kind: 'rain_start', url: 'day24://radar' },
} as PushMessageDraft;

test('小米投递仅发给指定 RegID，并使用获批的降雨频道', async t => {
  const env = { MIPUSH_APP_SECRET: 'test-secret', MIPUSH_RAIN_CHANNEL_ID: 'rain-approved',
    MIPUSH_ALERT_CHANNEL_ID: 'alert-approved' } as Env;
  const request = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, 'https://api.xmpush.xiaomi.com/v3/message/regid');
    assert.equal(new Headers(init.headers).get('Authorization'), 'key=test-secret');
    const body = init.body as URLSearchParams;
    assert.equal(body.get('registration_id'), 'reg-test-12345678');
    assert.equal(body.get('restricted_package_name'), 'app.day24.mobile');
    assert.equal(body.get('extra.channel_id'), 'rain-approved');
    assert.equal(body.get('pass_through'), '0');
    assert.equal(body.get('time_to_live'), '900000');
    return Response.json({ code: 0, result: 'ok' });
  });
  await assert.rejects(sendMiPush({} as Env, 'reg-test-12345678', [draft]), /未配置/);
  assert.equal(request.mock.callCount(), 0);
  assert.equal(await sendMiPush(env, 'reg-test-12345678', [draft]), 1);
});

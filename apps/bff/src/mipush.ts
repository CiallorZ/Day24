import { PUSH_CHANNELS } from '@day24/contract';
import type { Env } from './types.js';
import type { PushMessageDraft } from './push-events.js';
import { fetchWithTimeout } from './timeout.js';

const host = 'https://api.xmpush.xiaomi.com/v3/message/regid';
const pkg = 'app.day24.mobile';

export function miPushConfigured(env: Env) {
  return Boolean(env.MIPUSH_APP_SECRET?.trim() && env.MIPUSH_RAIN_CHANNEL_ID?.trim() && env.MIPUSH_ALERT_CHANNEL_ID?.trim());
}

export async function sendMiPush(env: Env, regId: string, drafts: PushMessageDraft[]): Promise<number> {
  const secret = env.MIPUSH_APP_SECRET?.trim();
  const rain = env.MIPUSH_RAIN_CHANNEL_ID?.trim();
  const alert = env.MIPUSH_ALERT_CHANNEL_ID?.trim();
  if (!secret || !rain || !alert) throw new Error('Mi Push 通道未配置');
  let accepted = 0;
  for (const draft of drafts) {
    const data = new URLSearchParams({
      registration_id: regId,
      restricted_package_name: pkg,
      title: draft.title.slice(0, 49),
      description: draft.body.slice(0, 127),
      payload: JSON.stringify(draft.data),
      pass_through: '0',
      notify_type: '0',
      time_to_live: String(Math.min(draft.ttl * 1000, 86_400_000)),
      'extra.channel_id': draft.channelId === PUSH_CHANNELS.rain ? rain : alert,
      'extra.notify_effect': '1',
    });
    const response = await fetchWithTimeout(host, {
      method: 'POST',
      headers: { Authorization: 'key=' + secret, 'content-type': 'application/x-www-form-urlencoded' },
      body: data,
    });
    const result = await response.json().catch(() => null) as { code?: unknown; result?: unknown } | null;
    if (!response.ok || result?.result !== 'ok' || result.code !== 0) {
      throw new Error('Mi Push 投递失败 HTTP ' + response.status + ' code ' + (typeof result?.code === 'number' ? result.code : '未知'));
    }
    accepted += 1;
  }
  return accepted;
}

import type { PushMessageDraft } from './push-events.js';
import type { Env } from './types.js';
import { fetchWithTimeout } from './timeout.js';

const DEFAULT_HOST = 'https://restapi.getui.com/v2';

type AuthBody = { code?: number | string; msg?: string; data?: { token?: string; expire_time?: string | number } };
type PushBody = { code?: number | string; msg?: string; data?: Record<string, Record<string, string>> };

let cached: { key: string; token: string; expiresAt: number } | null = null;

export function upaConfigured(env: Env): boolean {
  return Boolean(env.UPA_APP_ID?.trim() && env.UPA_APP_KEY?.trim() && env.UPA_MASTER_SECRET?.trim());
}

export function resetUpaAuthCache(): void {
  cached = null;
}

export async function upaSign(appKey: string, timestamp: string, masterSecret: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${appKey}${timestamp}${masterSecret}`));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function baseUrl(env: Env): string {
  return (env.UPA_BASE_URL?.trim() || `${DEFAULT_HOST}/${env.UPA_APP_ID}`).replace(/\/$/, '');
}

function succeeded(code: number | string | undefined): boolean {
  return code === 0 || code === '0';
}

async function authToken(env: Env, force = false): Promise<string> {
  const appKey = env.UPA_APP_KEY ?? '';
  const secret = env.UPA_MASTER_SECRET ?? '';
  const key = `${env.UPA_APP_ID}:${appKey}:${baseUrl(env)}`;
  if (!force && cached && cached.key === key && cached.expiresAt - Date.now() > 60_000) return cached.token;
  const timestamp = String(Date.now());
  const response = await fetchWithTimeout(`${baseUrl(env)}/auth`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sign: await upaSign(appKey, timestamp, secret), timestamp, appkey: appKey }),
  });
  const body = await response.json().catch(() => null) as AuthBody | null;
  if (!response.ok || !body || !succeeded(body.code) || !body.data?.token) {
    throw new Error(`unified push auth ${response.status}`);
  }
  const expireAt = Number(body.data.expire_time);
  cached = { key, token: body.data.token, expiresAt: Number.isFinite(expireAt) ? expireAt : Date.now() + 60 * 60_000 };
  return body.data.token;
}

function invalidCid(body: PushBody): boolean {
  const rows = Object.values(body.data ?? {});
  return rows.some((row) => Object.values(row).some((value) => typeof value === 'string' && /invalid|not_?exist|not_?found/i.test(value)));
}

export async function sendUpaPush(env: Env, cid: string, drafts: PushMessageDraft[]): Promise<{ delivered: number; invalidToken: boolean }> {
  if (!upaConfigured(env)) throw new Error('unified push is not configured');
  if (!drafts.length) return { delivered: 0, invalidToken: false };
  let token = await authToken(env);
  let delivered = 0;
  let invalidToken = false;
  for (const draft of drafts) {
    const payload = JSON.stringify(draft.data);
    const notification = { title: draft.title, body: draft.body, click_type: 'payload', payload };
    const request = {
      request_id: crypto.randomUUID().replace(/-/g, '').slice(0, 32),
      settings: { ttl: Math.min(draft.ttl * 1000, 3 * 24 * 60 * 60 * 1000) },
      audience: { cid: [cid] },
      push_message: { notification },
      push_channel: { android: { ups: { notification } } },
    };
    let response = await fetchWithTimeout(`${baseUrl(env)}/push/single/cid`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', token },
      body: JSON.stringify(request),
    });
    let body = await response.json().catch(() => null) as PushBody | null;
    if (body && (body.code === 10001 || body.code === '10001')) {
      token = await authToken(env, true);
      response = await fetchWithTimeout(`${baseUrl(env)}/push/single/cid`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', token },
        body: JSON.stringify(request),
      });
      body = await response.json().catch(() => null) as PushBody | null;
    }
    if (!response.ok || !body || !succeeded(body.code)) throw new Error(`unified push ${response.status}`);
    if (invalidCid(body)) invalidToken = true;
    else delivered += 1;
  }
  return { delivered, invalidToken };
}

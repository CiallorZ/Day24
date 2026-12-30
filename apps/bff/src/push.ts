import {
  PushSubscribeRequest,
  PushSubscriptionResponse,
  PushUnsubscribeRequest,
  ScreenQuery,
  type ScreenBundle,
  type PushSubscriptionResponse as PushSubscriptionResponseBody,
} from '@day24/contract';
import { planPushNotifications, type PushMessageDraft, type PushState, type PushSubscriptionRecord } from './push-events.js';
import { getScreenBundle, screenCacheKey } from './screen-cache.js';
import type { Env, KVNamespace } from './types.js';
import { miPushConfigured, sendMiPush } from './mipush.js';
import { sendUpaPush, upaConfigured } from './upa-push.js';
import { fetchWithTimeout, isTimeoutError } from './timeout.js';
import { EXPO_PUSH_TOKEN_PATTERN } from '@day24/contract';
import { decryptPushToken, encryptPushToken, isEncryptedPushToken } from './push-crypto.js';
import { PUSH_SCAN_LOCK_RENEW_AFTER_MS, scanLockFor, type ScanLock } from './push-lock.js';

const PUSH_SUB_PREFIX = 'push:sub:';
const PUSH_STATE_PREFIX = 'push:state:';
const PUSH_SUBSCRIPTION_TTL = 180 * 24 * 60 * 60;
const PUSH_STATE_TTL = 30 * 24 * 60 * 60;
const DEFAULT_EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const DEFAULT_EXPO_RECEIPTS_URL = 'https://exp.host/--/api/v2/push/getReceipts';
const EXPO_BATCH_SIZE = 100;
const RECEIPT_MIN_AGE_MS = 60_000;
const SWEEP_CONCURRENCY = 4;
const LIST_PAGE_SIZE = 1000;

type ExpoPushTicket =
  | { status: 'ok'; id: string; message?: string }
  | { status: 'error'; message?: string; details?: { error?: string } };

type ExpoReceipt = {
  status?: 'ok' | 'error';
  message?: string;
  details?: { error?: string };
};

type ExpoPushPayload = {
  to: string;
  title: string;
  body: string;
  data: PushMessageDraft['data'];
  sound?: 'default';
  channelId: string;
  priority: 'default' | 'high';
  ttl: number;
};

type StoredPushRecord = Omit<PushSubscriptionRecord, 'token'> & {
  token?: string;
  tokenEnc?: string;
};

export type PushSweepSummary = {
  scanned: number;
  sent: number;
  skipped: number;
  removed: number;
  failed: number;
  deadLetterCount: number;
};

export async function hashPushToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

const subscriptionKey = (hash: string) => `${PUSH_SUB_PREFIX}${hash}`;
const stateKey = (hash: string) => `${PUSH_STATE_PREFIX}${hash}`;
const roundCoordinate = (value: number) => Math.round(value * 100) / 100;

function emptySummary(): PushSweepSummary {
  return { scanned: 0, sent: 0, skipped: 0, removed: 0, failed: 0, deadLetterCount: 0 };
}

async function readJson<T>(env: Env, key: string): Promise<T | null> {
  const raw = await env.DAY24_CACHE.get(key);
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function deleteKey(env: Env, key: string): Promise<void> {
  await env.DAY24_CACHE.delete?.(key);
}

/** 完整游标翻页。Cloudflare KV 单页最多约 1000 条，超过 1 万条也不能截断。 */
async function listKeys(kv: KVNamespace, prefix: string): Promise<string[]> {
  if (!kv.list) throw new Error('KV list unavailable');
  const names: string[] = [];
  let cursor: string | undefined;
  let complete = false;
  while (!complete) {
    const result = await kv.list({ prefix, limit: LIST_PAGE_SIZE, ...(cursor ? { cursor } : {}) });
    names.push(...result.keys.map((item) => item.name));
    complete = result.list_complete || !result.cursor;
    cursor = result.cursor;
  }
  return names;
}

async function sealToken(env: Env, token: string): Promise<Pick<StoredPushRecord, 'token' | 'tokenEnc'>> {
  const secret = env.PUSH_TOKEN_ENCRYPTION_KEY?.trim();
  if (!secret) return { token };
  return { tokenEnc: await encryptPushToken(token, secret) };
}

async function revealToken(env: Env, stored: StoredPushRecord): Promise<string | null> {
  const secret = env.PUSH_TOKEN_ENCRYPTION_KEY?.trim();
  if (stored.tokenEnc) {
    if (!secret) return null;
    try {
      return await decryptPushToken(stored.tokenEnc, secret);
    } catch {
      return null;
    }
  }
  if (typeof stored.token === 'string' && stored.token && !isEncryptedPushToken(stored.token)) {
    return stored.token;
  }
  if (typeof stored.token === 'string' && isEncryptedPushToken(stored.token)) {
    if (!secret) return null;
    try {
      return await decryptPushToken(stored.token, secret);
    } catch {
      return null;
    }
  }
  return null;
}

async function parseRecord(env: Env, raw: unknown): Promise<PushSubscriptionRecord | 'undecryptable' | null> {
  if (!raw || typeof raw !== 'object') return null;
  const stored = raw as StoredPushRecord;
  const token = await revealToken(env, stored);
  if (!token) {
    if (stored.tokenEnc || (typeof stored.token === 'string' && isEncryptedPushToken(stored.token))) return 'undecryptable';
    return null;
  }
  const parsed = PushSubscribeRequest.safeParse({ ...stored, token });
  if (!parsed.success) return null;
  const fallback = new Date().toISOString();
  return {
    ...parsed.data,
    createdAt: typeof stored.createdAt === 'string' ? stored.createdAt : fallback,
    updatedAt: typeof stored.updatedAt === 'string' ? stored.updatedAt : fallback,
  };
}

async function persistRecord(env: Env, key: string, record: PushSubscriptionRecord): Promise<void> {
  const sealed = await sealToken(env, record.token);
  const stored: StoredPushRecord = {
    ...record,
    ...sealed,
  };
  if (sealed.tokenEnc) delete stored.token;
  await env.DAY24_CACHE.put(key, JSON.stringify(stored), { expirationTtl: PUSH_SUBSCRIPTION_TTL });
}

export async function subscribePush(env: Env, input: unknown, now = new Date()): Promise<PushSubscriptionResponseBody> {
  const request = PushSubscribeRequest.parse(input);
  const hash = await hashPushToken(request.token);
  const key = subscriptionKey(hash);

  if (!request.preferences.rain && !request.preferences.alerts) {
    await deleteKey(env, key);
    await deleteKey(env, stateKey(hash));
    return PushSubscriptionResponse.parse({ ok: true, subscribed: false });
  }

  const existing = await parseRecord(env, await readJson<unknown>(env, key));
  const prior = existing && existing !== 'undecryptable' ? existing : null;
  const channel = request.channel ?? (EXPO_PUSH_TOKEN_PATTERN.test(request.token) ? 'expo' : 'upa');
  if (channel === 'mipush' && !miPushConfigured(env)) throw new Error('Mi Push 通道未配置');
  const record: PushSubscriptionRecord = {
    token: request.token,
    channel,
    platform: request.platform,
    place: {
      ...request.place,
      lat: roundCoordinate(request.place.lat),
      lon: roundCoordinate(request.place.lon),
    },
    preferences: request.preferences,
    createdAt: prior?.createdAt ?? now.toISOString(),
    updatedAt: now.toISOString(),
  };
  await persistRecord(env, key, record);
  return PushSubscriptionResponse.parse({ ok: true, subscribed: true });
}

export async function unsubscribePush(env: Env, input: unknown): Promise<PushSubscriptionResponseBody> {
  const request = PushUnsubscribeRequest.parse(input);
  const hash = await hashPushToken(request.token);
  await deleteKey(env, subscriptionKey(hash));
  await deleteKey(env, stateKey(hash));
  return PushSubscriptionResponse.parse({ ok: true, subscribed: false });
}

function payloadFor(draft: PushMessageDraft, token: string): ExpoPushPayload {
  return {
    to: token,
    title: draft.title,
    body: draft.body,
    data: draft.data,
    ...(draft.kind === 'alert' || draft.kind === 'alert_upgrade' ? { sound: 'default' as const } : {}),
    channelId: draft.channelId,
    priority: draft.priority,
    ttl: draft.ttl,
  };
}

async function expoHeaders(env: Env): Promise<Record<string, string>> {
  return {
    accept: 'application/json',
    'content-type': 'application/json',
    ...(env.EXPO_PUSH_ACCESS_TOKEN ? { authorization: `Bearer ${env.EXPO_PUSH_ACCESS_TOKEN}` } : {}),
  };
}

async function sendExpoPush(env: Env, payloads: ExpoPushPayload[]): Promise<ExpoPushTicket[]> {
  const tickets: ExpoPushTicket[] = [];
  const url = env.EXPO_PUSH_URL || DEFAULT_EXPO_PUSH_URL;
  for (let offset = 0; offset < payloads.length; offset += EXPO_BATCH_SIZE) {
    const batch = payloads.slice(offset, offset + EXPO_BATCH_SIZE);
    const response = await fetchWithTimeout(url, {
      method: 'POST',
      headers: await expoHeaders(env),
      body: JSON.stringify(batch),
    });
    if (!response.ok) throw new Error(`expo push ${response.status}`);
    const body = await response.json().catch(() => null) as { data?: unknown } | null;
    if (!body || !Array.isArray(body.data) || body.data.length !== batch.length) {
      throw new Error('expo push returned an unexpected ticket list');
    }
    tickets.push(...body.data as ExpoPushTicket[]);
  }
  return tickets;
}

async function fetchReceipts(env: Env, ids: string[]): Promise<Record<string, ExpoReceipt>> {
  if (!ids.length) return {};
  const response = await fetchWithTimeout(env.EXPO_PUSH_RECEIPTS_URL || DEFAULT_EXPO_RECEIPTS_URL, {
    method: 'POST',
    headers: await expoHeaders(env),
    body: JSON.stringify({ ids }),
  });
  if (!response.ok) throw new Error(`expo receipts ${response.status}`);
  const body = await response.json().catch(() => null) as { data?: unknown } | null;
  if (!body || !body.data || typeof body.data !== 'object' || Array.isArray(body.data)) {
    throw new Error('expo receipts returned an unexpected body');
  }
  return body.data as Record<string, ExpoReceipt>;
}

function invalidTokenError(code: string | undefined): boolean {
  return code === 'DeviceNotRegistered' || code === 'MismatchSenderId' || code === 'InvalidPushToken';
}

async function cleanupReceipts(env: Env, state: PushState | null, nowMs: number): Promise<{ state: PushState | null; invalidToken: boolean }> {
  const pending = state?.pendingTickets;
  if (!pending) return { state, invalidToken: false };
  const due = Object.entries(pending)
    .filter(([, at]) => nowMs - at >= RECEIPT_MIN_AGE_MS)
    .slice(0, EXPO_BATCH_SIZE)
    .map(([id]) => id);
  if (!due.length) return { state, invalidToken: false };

  let receipts: Record<string, ExpoReceipt>;
  try {
    receipts = await fetchReceipts(env, due);
  } catch (error) {
    console.warn('push receipts failed', error instanceof Error ? error.message : 'unknown');
    return { state, invalidToken: false };
  }

  const remaining = { ...pending };
  let invalidToken = false;
  for (const id of due) {
    const receipt = receipts[id];
    if (!receipt) continue;
    delete remaining[id];
    if (receipt.status === 'error' && invalidTokenError(receipt.details?.error)) invalidToken = true;
  }
  const next: PushState | null = state ? {
    ...state,
    ...(Object.keys(remaining).length ? { pendingTickets: remaining } : {}),
  } : null;
  if (next && !Object.keys(remaining).length) delete next.pendingTickets;
  return { state: next, invalidToken };
}

async function saveState(env: Env, hash: string, state: PushState): Promise<void> {
  await env.DAY24_CACHE.put(stateKey(hash), JSON.stringify(state), { expirationTtl: PUSH_STATE_TTL });
}

async function saveStateIfChanged(env: Env, hash: string, before: PushState | null, after: PushState): Promise<void> {
  if (before && JSON.stringify(before) === JSON.stringify(after)) return;
  await saveState(env, hash, after);
}

async function deadLetter(env: Env, key: string, hash: string, summary: PushSweepSummary): Promise<void> {
  await deleteKey(env, key);
  await deleteKey(env, stateKey(hash));
  summary.removed += 1;
  summary.deadLetterCount += 1;
}

type BundleLoader = (query: ScreenQuery, name: string) => Promise<ScreenBundle>;

async function processSubscription(
  env: Env,
  key: string,
  raw: unknown,
  now: Date,
  summary: PushSweepSummary,
  loadBundle: BundleLoader,
): Promise<void> {
  const hash = key.slice(PUSH_SUB_PREFIX.length);
  const record = await parseRecord(env, raw);
  if (record === 'undecryptable') {
    await deadLetter(env, key, hash, summary);
    return;
  }
  if (!record) {
    await deleteKey(env, key);
    summary.removed += 1;
    return;
  }
  if (!record.preferences.rain && !record.preferences.alerts) {
    await deleteKey(env, key);
    await deleteKey(env, stateKey(hash));
    summary.removed += 1;
    return;
  }

  const nowMs = now.getTime();
  let state = await readJson<PushState>(env, stateKey(hash));
  const persistedState = state;
  const cleaned = await cleanupReceipts(env, state, nowMs);
  if (cleaned.invalidToken) {
    await deadLetter(env, key, hash, summary);
    return;
  }
  if (cleaned.state !== state) state = cleaned.state;

  const query = ScreenQuery.parse({
    lat: record.place.lat,
    lon: record.place.lon,
    tz: record.place.tz,
    hours: 48,
    days: 7,
    units: 'metric',
    aqiScale: 'cn',
    lang: 'zh',
  });
  const bundle = await loadBundle(query, record.place.name);
  const planned = planPushNotifications({ subscription: record, bundle, state: state ?? undefined, now });

  if (!planned.messages.length) {
    summary.skipped += 1;
    await saveStateIfChanged(env, hash, persistedState, planned.state);
    return;
  }

  if (record.channel === 'mipush') {
    summary.sent += await sendMiPush(env, record.token, planned.messages);
    delete planned.state.pendingTickets;
    await saveStateIfChanged(env, hash, persistedState, planned.state);
    return;
  }
  const tickets = record.channel === 'upa' || (!record.channel && !EXPO_PUSH_TOKEN_PATTERN.test(record.token))
    ? null
    : await sendExpoPush(env, planned.messages.map((draft) => payloadFor(draft, record.token)));
  if (!tickets) {
    if (!upaConfigured(env)) throw new Error('unified push is not configured');
    const sent = await sendUpaPush(env, record.token, planned.messages);
    if (sent.invalidToken) {
      await deadLetter(env, key, hash, summary);
      return;
    }
    summary.sent += sent.delivered;
    delete planned.state.pendingTickets;
    await saveStateIfChanged(env, hash, persistedState, planned.state);
    return;
  }
  let invalidToken = false;
  const pendingTickets = { ...(planned.state.pendingTickets ?? {}) };
  let delivered = 0;
  for (const ticket of tickets) {
    if (ticket.status === 'ok' && typeof ticket.id === 'string') {
      pendingTickets[ticket.id] = nowMs;
      delivered += 1;
      continue;
    }
    const code = ticket.status === 'error' ? ticket.details?.error : undefined;
    if (invalidTokenError(code)) invalidToken = true;
    else console.warn('push ticket rejected', code ?? 'unknown');
  }
  summary.sent += delivered;
  if (invalidToken) {
    await deadLetter(env, key, hash, summary);
    return;
  }
  if (Object.keys(pendingTickets).length) planned.state.pendingTickets = pendingTickets;
  else delete planned.state.pendingTickets;
  await saveStateIfChanged(env, hash, persistedState, planned.state);
}

export async function runPushSweep(env: Env, now = new Date(), lock: ScanLock = scanLockFor(env)): Promise<PushSweepSummary> {
  const held = await lock.acquire();
  if (!held) {
    const skipped = emptySummary();
    skipped.skipped = 1;
    return skipped;
  }

  let lockLost = false;
  let renewal = Promise.resolve();
  const renew = lock.renew?.bind(lock);
  const renewTimer = renew ? setInterval(() => {
    renewal = renewal.then(async () => {
      if (lockLost) return;
      try {
        if (!(await renew(held.owner))) lockLost = true;
      } catch {
        lockLost = true;
      }
    });
  }, lock.renewAfterMs ?? PUSH_SCAN_LOCK_RENEW_AFTER_MS) : undefined;

  try {
    const keys = await listKeys(env.DAY24_CACHE, PUSH_SUB_PREFIX);
    const summary = emptySummary();
    summary.scanned = keys.length;

    const screenFlights = new Map<string, Promise<ScreenBundle>>();
    const loadBundle: BundleLoader = (query, name) => {
      const cacheKey = screenCacheKey(query);
      let flight = screenFlights.get(cacheKey);
      if (!flight) {
        flight = getScreenBundle(env, query, name).then((result) => result.bundle);
        screenFlights.set(cacheKey, flight);
      }
      return flight;
    };

    let cursor = 0;
    const runner = async () => {
      while (!lockLost && cursor < keys.length) {
        const key = keys[cursor]!;
        cursor += 1;
        try {
          const raw = await readJson<unknown>(env, key);
          await processSubscription(env, key, raw, now, summary, loadBundle);
        } catch (error) {
          summary.failed += 1;
          const reason = isTimeoutError(error) ? 'timeout' : error instanceof Error ? error.message : 'unknown';
          console.error('push subscription failed', reason);
        }
      }
    };
    const workers = Array.from({ length: Math.min(SWEEP_CONCURRENCY, keys.length) }, () => runner());
    await Promise.all(workers);
    await renewal;
    if (lockLost) throw new Error('push scan lock lost');
    return summary;
  } finally {
    if (renewTimer !== undefined) clearInterval(renewTimer);
    await renewal;
    await lock.release(held.owner);
  }
}

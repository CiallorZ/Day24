import type { DurableObjectNamespace, DurableObjectState, Env, KVNamespace } from './types.js';

export type ScanLockHandle = { owner: string };

export interface ScanLock {
  acquire(): Promise<ScanLockHandle | null>;
  release(owner: string): Promise<void>;
  /** 续租失败或租约已被其他 owner 接管时返回 false。 */
  renew?(owner: string): Promise<boolean>;
  /** 建议的续租间隔；未提供时由调用方使用默认值。 */
  renewAfterMs?: number;
}

export const PUSH_SCAN_LOCK_KEY = 'push:lock:scan';
export const PUSH_SCAN_LOCK_TTL_SEC = 240;
export const PUSH_SCAN_LOCK_RENEW_AFTER_MS = 60_000;

type LeaseRecord = { owner: string; expiresAt: number };

function renewAfterMs(ttlSec: number): number {
  return Math.max(1_000, Math.floor(ttlSec * 1000 / 3));
}

/**
 * KV 租约仅供未绑定 DO 的本地开发与测试使用；get + put 不能提供跨 isolate 严格互斥。
 */
export function kvScanLock(
  kv: KVNamespace,
  key = PUSH_SCAN_LOCK_KEY,
  ttlSec = PUSH_SCAN_LOCK_TTL_SEC,
  now: () => number = Date.now,
): ScanLock {
  return {
    renewAfterMs: renewAfterMs(ttlSec),
    async acquire() {
      const raw = await kv.get(key);
      if (raw) {
        try {
          const current = JSON.parse(raw) as LeaseRecord;
          if (typeof current.expiresAt === 'number' && current.expiresAt > now()) return null;
        } catch {
          // 损坏的租约视为可抢占，避免扫描被永久卡住。
        }
      }
      const owner = crypto.randomUUID();
      const record: LeaseRecord = { owner, expiresAt: now() + ttlSec * 1000 };
      await kv.put(key, JSON.stringify(record), { expirationTtl: ttlSec });
      return { owner };
    },
    async renew(owner: string) {
      const raw = await kv.get(key);
      if (!raw) return false;
      try {
        const current = JSON.parse(raw) as LeaseRecord;
        if (current.owner !== owner || typeof current.expiresAt !== 'number' || current.expiresAt <= now()) return false;
        const record: LeaseRecord = { owner, expiresAt: now() + ttlSec * 1000 };
        await kv.put(key, JSON.stringify(record), { expirationTtl: ttlSec });
        return true;
      } catch {
        return false;
      }
    },
    async release(owner: string) {
      const raw = await kv.get(key);
      if (!raw) return;
      try {
        const current = JSON.parse(raw) as LeaseRecord;
        if (current.owner !== owner) return;
      } catch {
        return;
      }
      await kv.delete?.(key);
    },
  };
}

type LockRequest = { owner?: unknown; ttlSec?: unknown };

function lockResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function validOwner(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function validTtl(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

/** 单个具名 DO 串行化 acquire / renew / release，存储租约以支持崩溃后的过期接管。 */
export class PushScanLock {
  constructor(private readonly state: DurableObjectState) {}

  protected now(): number {
    return Date.now();
  }

  private async lease(): Promise<LeaseRecord | undefined> {
    return this.state.storage.get<LeaseRecord>('lease');
  }

  async fetch(request: Request): Promise<Response> {
    if (request.method !== 'POST') return lockResponse({ error: 'method not allowed' }, 405);
    const action = new URL(request.url).pathname;
    if (action !== '/acquire' && action !== '/renew' && action !== '/release') {
      return lockResponse({ error: 'not found' }, 404);
    }

    let body: LockRequest;
    try {
      body = await request.json() as LockRequest;
    } catch {
      return lockResponse({ error: 'invalid json' }, 400);
    }
    if (!validOwner(body.owner)) return lockResponse({ error: 'owner required' }, 400);
    const ttlSec = body.ttlSec ?? PUSH_SCAN_LOCK_TTL_SEC;
    if (!validTtl(ttlSec)) return lockResponse({ error: 'invalid ttl' }, 400);
    const owner = body.owner;

    return this.state.blockConcurrencyWhile(async () => {
      const current = await this.lease();
      const active = current !== undefined
        && validOwner(current.owner)
        && typeof current.expiresAt === 'number'
        && current.expiresAt > this.now();

      if (action === '/acquire') {
        if (active) return lockResponse({ acquired: false });
        const record: LeaseRecord = { owner, expiresAt: this.now() + ttlSec * 1000 };
        await this.state.storage.put('lease', record);
        return lockResponse({ acquired: true, owner });
      }

      if (action === '/renew') {
        if (!active || current.owner !== owner) return lockResponse({ renewed: false });
        await this.state.storage.put('lease', { owner, expiresAt: this.now() + ttlSec * 1000 } satisfies LeaseRecord);
        return lockResponse({ renewed: true });
      }

      if (current?.owner === owner) {
        await this.state.storage.delete('lease');
        return lockResponse({ released: true });
      }
      return lockResponse({ released: false });
    });
  }
}

type LockResult = {
  acquired?: boolean;
  renewed?: boolean;
  owner?: string;
};

/** 生产首选：所有 Worker isolate 都通过同一个具名 DO 协调扫描租约。 */
export function durableObjectScanLock(
  namespace: DurableObjectNamespace,
  key = PUSH_SCAN_LOCK_KEY,
  ttlSec = PUSH_SCAN_LOCK_TTL_SEC,
): ScanLock {
  const stub = namespace.get(namespace.idFromName(key));
  const call = async (action: 'acquire' | 'renew' | 'release', owner: string): Promise<LockResult> => {
    const response = await stub.fetch(`https://push-scan-lock/${action}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ owner, ttlSec }),
    });
    if (!response.ok) throw new Error(`push scan lock ${action} failed: ${response.status}`);
    return response.json() as Promise<LockResult>;
  };

  return {
    renewAfterMs: renewAfterMs(ttlSec),
    async acquire() {
      const owner = crypto.randomUUID();
      const result = await call('acquire', owner);
      return result.acquired && result.owner ? { owner: result.owner } : null;
    },
    async renew(owner: string) {
      return (await call('renew', owner)).renewed === true;
    },
    async release(owner: string) {
      await call('release', owner);
    },
  };
}

/** wrangler.toml 的生产绑定优先；无 DO 绑定仅作为本地/测试兼容回退。 */
export function scanLockFor(env: Pick<Env, 'DAY24_CACHE' | 'PUSH_SCAN_LOCK'>): ScanLock {
  return env.PUSH_SCAN_LOCK ? durableObjectScanLock(env.PUSH_SCAN_LOCK) : kvScanLock(env.DAY24_CACHE);
}

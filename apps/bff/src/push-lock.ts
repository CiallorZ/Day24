import type { KVNamespace } from './types.js';

/**
 * 扫描互斥锁。Cloudflare KV 是最终一致的，同一 colo 内通常够用，
 * 但不能当作全球严格单飞。以后若要跨 isolate 严格互斥，可换成 Durable Object 适配器；
 * 当前仓库不添加尚未开通的 DO 绑定。
 */
export type ScanLockHandle = { owner: string };

export interface ScanLock {
  acquire(): Promise<ScanLockHandle | null>;
  release(owner: string): Promise<void>;
}

export const PUSH_SCAN_LOCK_KEY = 'push:lock:scan';
export const PUSH_SCAN_LOCK_TTL_SEC = 240;

type LeaseRecord = { owner: string; expiresAt: number };

export function kvScanLock(
  kv: KVNamespace,
  key = PUSH_SCAN_LOCK_KEY,
  ttlSec = PUSH_SCAN_LOCK_TTL_SEC,
  now: () => number = Date.now,
): ScanLock {
  return {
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

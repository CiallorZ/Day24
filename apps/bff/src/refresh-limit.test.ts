import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ScreenQuery } from '@day24/contract';
import { allowRefresh, REFRESH_LIMIT, refreshLimitKey, requestIp } from './refresh-limit.js';
import type { Env, KVNamespace } from './types.js';

const query = ScreenQuery.parse({ lat: '31.23', lon: '121.47', tz: 'Asia/Shanghai' });

function memoryKv(): KVNamespace & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    async get(key: string) {
      return store.get(key) ?? null;
    },
    async put(key: string, value: string) {
      store.set(key, value);
    },
  };
}

test('刷新限流键按 IP 与 0.01° 网格区分', () => {
  assert.equal(refreshLimitKey('1.1.1.1', query), 'refresh:1.1.1.1:31.23,121.47');
  assert.notEqual(refreshLimitKey('1.1.1.1', query), refreshLimitKey('8.8.8.8', query));
});

test('同一 IP 与网格在窗口内超过上限后拒绝继续强制刷新', async () => {
  const kv = memoryKv();
  const env = { DAY24_CACHE: kv } as unknown as Env;
  for (let index = 0; index < REFRESH_LIMIT; index += 1) {
    assert.equal(await allowRefresh(env, '9.9.9.9', query), true);
  }
  assert.equal(await allowRefresh(env, '9.9.9.9', query), false);
  assert.equal(await allowRefresh(env, '8.8.8.8', query), true);
});

test('requestIp 优先使用 Cloudflare 连接 IP', () => {
  const req = new Request('https://bff.test/v1/screen', {
    headers: { 'cf-connecting-ip': '203.0.113.9', 'x-forwarded-for': '198.51.100.2, 192.0.2.1' },
  });
  assert.equal(requestIp(req), '203.0.113.9');
});

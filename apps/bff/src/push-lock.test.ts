import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  durableObjectScanLock,
  PushScanLock,
  scanLockFor,
  type ScanLock,
} from './push-lock.js';
import type {
  DurableObjectNamespace,
  DurableObjectState,
  DurableObjectStorage,
  KVNamespace,
} from './types.js';

class MemoryStorage implements DurableObjectStorage {
  readonly values = new Map<string, unknown>();
  beforeFirstGet?: () => Promise<void>;

  async get<T>(key: string): Promise<T | undefined> {
    const gate = this.beforeFirstGet;
    this.beforeFirstGet = undefined;
    if (gate) await gate();
    return this.values.get(key) as T | undefined;
  }

  async put<T>(key: string, value: T): Promise<void> {
    this.values.set(key, value);
  }

  async delete(key: string): Promise<boolean> {
    return this.values.delete(key);
  }
}

class SerialState implements DurableObjectState {
  private tail: Promise<void> = Promise.resolve();

  constructor(readonly storage: MemoryStorage) {}

  blockConcurrencyWhile<T>(callback: () => Promise<T>): Promise<T> {
    const result = this.tail.then(callback, callback);
    this.tail = result.then(() => undefined, () => undefined);
    return result;
  }
}

class TestPushScanLock extends PushScanLock {
  constructor(state: DurableObjectState, private readonly clock: () => number) {
    super(state);
  }

  protected override now(): number {
    return this.clock();
  }
}

function fixture(ttlSec = 60): {
  lock: ScanLock;
  storage: MemoryStorage;
  namespace: DurableObjectNamespace;
  advance(ms: number): void;
} {
  let now = 1_000_000;
  const storage = new MemoryStorage();
  const state = new SerialState(storage);
  const object = new TestPushScanLock(state, () => now);
  const namespace: DurableObjectNamespace = {
    idFromName(name) {
      assert.equal(name, 'push:lock:scan');
      return name;
    },
    get(id) {
      assert.equal(id, 'push:lock:scan');
      return {
        fetch(input, init) {
          return object.fetch(new Request(input, init));
        },
      };
    },
  };
  return {
    lock: durableObjectScanLock(namespace, 'push:lock:scan', ttlSec),
    storage,
    namespace,
    advance(ms) {
      now += ms;
    },
  };
}

test('DO 扫描锁在并发获取时只允许一个 owner 持有租约', async () => {
  const { lock, storage } = fixture();
  let openFirstGet!: () => void;
  storage.beforeFirstGet = () => new Promise<void>((resolve) => {
    openFirstGet = resolve;
  });

  const first = lock.acquire();
  const second = lock.acquire();
  await new Promise<void>((resolve) => setImmediate(resolve));
  openFirstGet();
  const handles = await Promise.all([first, second]);
  const acquired = handles.filter((handle) => handle !== null);
  assert.equal(acquired.length, 1);
  assert.equal(handles.filter((handle) => handle === null).length, 1);

  await lock.release(acquired[0]!.owner);
  assert.notEqual(await lock.acquire(), null);
});

test('DO 扫描锁仅允许当前 owner 在过期前续租', async () => {
  const { lock, advance } = fixture(60);
  const held = await lock.acquire();
  assert.ok(held);
  assert.equal(await lock.renew?.('wrong-owner'), false);

  advance(30_000);
  assert.equal(await lock.renew?.(held.owner), true);
  advance(50_000);
  assert.equal(await lock.acquire(), null, '续租后的租约不应按原到期时间释放');

  advance(10_001);
  assert.equal(await lock.renew?.(held.owner), false, '过期租约不能复活');
  const successor = await lock.acquire();
  assert.ok(successor);
  assert.notEqual(successor.owner, held.owner);
});

test('DO 扫描锁拒绝错误 owner 释放，旧 owner 不能删除后继租约', async () => {
  const { lock, advance } = fixture(60);
  const first = await lock.acquire();
  assert.ok(first);

  await lock.release('wrong-owner');
  assert.equal(await lock.acquire(), null);

  advance(60_001);
  const successor = await lock.acquire();
  assert.ok(successor);
  await lock.release(first.owner);
  assert.equal(await lock.acquire(), null, '旧 owner 不得释放新 owner 的租约');
  await lock.release(successor.owner);
  assert.notEqual(await lock.acquire(), null);
});

test('DO 扫描锁在持有者崩溃且租约过期后允许恢复', async () => {
  const { lock, advance } = fixture(2);
  const first = await lock.acquire();
  assert.ok(first);
  assert.equal(await lock.acquire(), null);

  advance(2_001);
  const recovered = await lock.acquire();
  assert.ok(recovered);
  assert.notEqual(recovered.owner, first.owner);
  assert.equal(await lock.renew?.(recovered.owner), true);
});

test('生产锁选择器优先使用 DO 绑定而非 KV', async () => {
  const { namespace } = fixture();
  const kv = {
    async get(): Promise<string | null> {
      throw new Error('KV fallback must not be used');
    },
  } as unknown as KVNamespace;
  const lock = scanLockFor({ DAY24_CACHE: kv, PUSH_SCAN_LOCK: namespace });
  const held = await lock.acquire();
  assert.ok(held);
  assert.equal(await lock.acquire(), null);
  await lock.release(held.owner);
});

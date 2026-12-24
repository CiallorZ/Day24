import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fetchWithTimeout, isTimeoutError, timeoutSignal, UPSTREAM_TIMEOUT_MS } from './timeout.js';

test('上游超时上限不超过 8 秒', () => {
  assert.equal(UPSTREAM_TIMEOUT_MS, 8000);
  assert.equal(timeoutSignal().aborted, false);
});

test('超时信号会中止请求，fetchWithTimeout 把 AbortSignal 传给上游', async () => {
  const signal = timeoutSignal(20);
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(signal.aborted, true);
  assert.equal(isTimeoutError(Object.assign(new Error('aborted'), { name: 'TimeoutError' })), true);

  const original = globalThis.fetch;
  let seen: AbortSignal | undefined;
  globalThis.fetch = (async (_input, init) => {
    seen = init?.signal ?? undefined;
    return new Response('{}', { status: 200 });
  }) as typeof fetch;
  try {
    const response = await fetchWithTimeout('https://example.test/ok', {}, 50);
    assert.equal(response.ok, true);
    assert.equal(seen instanceof AbortSignal, true);
  } finally {
    globalThis.fetch = original;
  }
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clientKeyAccepted, sameSecret } from './auth.js';

test('sameSecret 对相同密钥返回 true，对不同密钥返回 false', async () => {
  assert.equal(await sameSecret('abc', 'abc'), true);
  assert.equal(await sameSecret('abc', 'abd'), false);
  assert.equal(await sameSecret('', ''), true);
});

test('sameSecret 在长度不同时仍比较完整摘要，不因长度提前判定', async () => {
  assert.equal(await sameSecret('short', 'much-longer-secret'), false);
  assert.equal(await sameSecret('much-longer-secret', 'short'), false);
  assert.equal(await sameSecret('', 'secret'), false);
  assert.equal(await sameSecret('secret', ''), false);
});

test('未配置 CLIENT_KEY 时放行；配置后必须恒时匹配', async () => {
  assert.equal(await clientKeyAccepted(null, undefined), true);
  assert.equal(await clientKeyAccepted('anything', undefined), true);
  assert.equal(await clientKeyAccepted('client-secret', 'client-secret'), true);
  assert.equal(await clientKeyAccepted('nope', 'client-secret'), false);
  assert.equal(await clientKeyAccepted(null, 'client-secret'), false);
});

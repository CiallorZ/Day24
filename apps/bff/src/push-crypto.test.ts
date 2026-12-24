import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decryptPushToken, derivePushEncryptionKey, encryptPushToken, isEncryptedPushToken } from './push-crypto.js';

test('AES-256-GCM 封装可往返，篡改后拒绝解密', async () => {
  const token = 'ExponentPushToken[test-token-1234567890]';
  const secret = 'unit-test-push-encryption-secret';
  const sealed = await encryptPushToken(token, secret);
  assert.equal(isEncryptedPushToken(sealed), true);
  assert.equal(sealed.includes(token), false);
  assert.equal(await decryptPushToken(sealed, secret), token);

  const tampered = `${sealed.slice(0, -2)}aa`;
  await assert.rejects(() => decryptPushToken(tampered, secret), /invalid|malformed/);
});

test('32 字节 Base64 密钥可直接使用，普通字符串走 SHA-256 派生', async () => {
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const b64 = btoa(String.fromCharCode(...raw));
  const fromB64 = await derivePushEncryptionKey(b64);
  const fromPhrase = await derivePushEncryptionKey('phrase-secret');
  assert.equal(fromB64.algorithm.name, 'AES-GCM');
  assert.equal(fromPhrase.algorithm.name, 'AES-GCM');
  const token = 'ExponentPushToken[abcdefghijklmnopqrstuv]';
  assert.equal(await decryptPushToken(await encryptPushToken(token, b64), b64), token);
});

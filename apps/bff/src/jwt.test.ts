import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import { test } from 'node:test';
import { signJwt } from './jwt.js';

test('和风 JWT 只带 iss/sub/iat/exp，并用 Ed25519 签名', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString().replace(/\n/g, '\\n');
  const now = new Date('2026-12-24T03:00:30.000Z');
  const token = await signJwt({
    developerId: 'QTESTDEV01',
    projectId: 'PROJECT01',
    keyId: 'CREDENTIAL1',
    privateKeyPem: pem,
    now,
    ttlSeconds: 900,
  });
  const [headerPart, payloadPart, signaturePart] = token.split('.');
  assert.equal(token.split('.').length, 3);
  const header = JSON.parse(Buffer.from(headerPart!, 'base64url').toString());
  const payload = JSON.parse(Buffer.from(payloadPart!, 'base64url').toString());
  assert.deepEqual(header, { alg: 'EdDSA', kid: 'CREDENTIAL1' });
  assert.equal(payload.iss, 'QTESTDEV01');
  assert.equal(payload.sub, 'PROJECT01');
  assert.equal(payload.iat, Math.floor(now.getTime() / 1000) - 30);
  assert.equal(payload.exp, payload.iat + 900);
  assert.equal(verify(null, Buffer.from(`${headerPart}.${payloadPart}`), publicKey, Buffer.from(signaturePart!, 'base64url')), true);
});

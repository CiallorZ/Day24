/**
 * 和风天气 JWT 身份认证。
 *
 * 事实（docs/05 §1）：API KEY 从 2027-02-01 起逐步限制，新 SDK 只支持 JWT；
 * 每个账号还有独立的 API Host。私钥只能待在 BFF，客户端永远拿不到。
 *
 * 控制台「凭据」下发的是 Ed25519 密钥；若你的项目是 P-256，把 alg 改成 'ES256'。
 * M0 任务 T-0.6：用一次真实请求确认算法与 claim，然后把默认值写死。
 */
export type JwtAlg = 'EdDSA' | 'ES256';

const enc = new TextEncoder();

function b64url(input: Uint8Array | string): string {
  const bytes = typeof input === 'string' ? enc.encode(input) : input;
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function pemToDer(pem: string): ArrayBuffer {
  const body = pem.replace(/-----BEGIN [^-]+-----/, '').replace(/-----END [^-]+-----/, '').replace(/\s+/g, '');
  const raw = atob(body);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  // WebCrypto 的 BufferSource 要求底层是 ArrayBuffer（不能是 SharedArrayBuffer）
  return out.buffer.slice(0, out.byteLength) as ArrayBuffer;
}

export type JwtInput = {
  projectId: string;
  keyId: string;
  privateKeyPem: string;
  alg?: JwtAlg;
  ttlSeconds?: number;
  now?: Date;
};

export async function signJwt({
  projectId,
  keyId,
  privateKeyPem,
  alg = 'EdDSA',
  ttlSeconds = 900,
  now = new Date(),
}: JwtInput): Promise<string> {
  const der = pemToDer(privateKeyPem);
  const key =
    alg === 'EdDSA'
      ? await crypto.subtle.importKey('pkcs8', der, { name: 'Ed25519' }, false, ['sign'])
      : await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);

  const iat = Math.floor(now.getTime() / 1000);
  const header = b64url(JSON.stringify({ alg, kid: keyId, typ: 'JWT' }));
  const payload = b64url(JSON.stringify({ sub: projectId, iat, exp: iat + ttlSeconds }));
  const signingInput = `${header}.${payload}`;

  const sig =
    alg === 'EdDSA'
      ? await crypto.subtle.sign({ name: 'Ed25519' }, key, enc.encode(signingInput))
      : await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(signingInput));

  return `${signingInput}.${b64url(new Uint8Array(sig))}`;
}

type JwtEnv = { QWEATHER_PROJECT_ID: string; QWEATHER_KEY_ID: string; QWEATHER_PRIVATE_KEY_PEM: string };

/** 进程内复用：15 分钟有效期，提前 5 分钟刷新，避免每请求都签名 */
let cached: { token: string; expiresAt: number; key: string } | null = null;

export async function getJwt(env: JwtEnv, alg: JwtAlg = 'EdDSA'): Promise<string> {
  const key = `${env.QWEATHER_PROJECT_ID}:${env.QWEATHER_KEY_ID}:${alg}`;
  const now = Date.now();
  if (cached && cached.key === key && cached.expiresAt - now > 5 * 60_000) return cached.token;

  const token = await signJwt({
    projectId: env.QWEATHER_PROJECT_ID,
    keyId: env.QWEATHER_KEY_ID,
    privateKeyPem: env.QWEATHER_PRIVATE_KEY_PEM,
    alg,
  });
  cached = { token, expiresAt: now + 15 * 60_000, key };
  return token;
}

/**
 * 和风天气 JWT 身份认证。
 *
 * 控制台凭据是 Ed25519。Header 只放 alg 与 kid，Payload 只放 iss（开发者 ID）、
 * sub（项目 ID）、iat、exp。iat 提前 30 秒，避免控制台时钟略慢时直接 401。
 * 私钥只能待在 BFF，客户端永远拿不到。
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
  const normalized = pem.includes('\\n') ? pem.replace(/\\n/g, '\n') : pem;
  const body = normalized.replace(/-----BEGIN [^-]+-----/, '').replace(/-----END [^-]+-----/, '').replace(/\s+/g, '');
  const raw = atob(body);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out.buffer.slice(0, out.byteLength) as ArrayBuffer;
}

export type JwtInput = {
  developerId: string;
  projectId: string;
  keyId: string;
  privateKeyPem: string;
  alg?: JwtAlg;
  ttlSeconds?: number;
  now?: Date;
};

export async function signJwt({
  developerId,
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

  const iat = Math.floor(now.getTime() / 1000) - 30;
  const header = b64url(JSON.stringify({ alg, kid: keyId }));
  const payload = b64url(JSON.stringify({ iss: developerId, sub: projectId, iat, exp: iat + ttlSeconds }));
  const signingInput = `${header}.${payload}`;

  const sig =
    alg === 'EdDSA'
      ? await crypto.subtle.sign({ name: 'Ed25519' }, key, enc.encode(signingInput))
      : await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(signingInput));

  return `${signingInput}.${b64url(new Uint8Array(sig))}`;
}

type JwtEnv = {
  QWEATHER_DEVELOPER_ID?: string;
  QWEATHER_PROJECT_ID: string;
  QWEATHER_KEY_ID: string;
  QWEATHER_PRIVATE_KEY_PEM: string;
};

/** 进程内复用：15 分钟有效期，提前 5 分钟刷新，避免每请求都签名 */
let cached: { token: string; expiresAt: number; key: string } | null = null;

export function clearJwtCache(): void {
  cached = null;
}

export async function getJwt(env: JwtEnv, alg: JwtAlg = 'EdDSA', force = false): Promise<string> {
  const developerId = env.QWEATHER_DEVELOPER_ID?.trim();
  if (!developerId) throw new Error('QWEATHER_DEVELOPER_ID missing');
  const key = `${developerId}:${env.QWEATHER_PROJECT_ID}:${env.QWEATHER_KEY_ID}:${alg}`;
  const now = Date.now();
  if (!force && cached && cached.key === key && cached.expiresAt - now > 5 * 60_000) return cached.token;

  const token = await signJwt({
    developerId,
    projectId: env.QWEATHER_PROJECT_ID,
    keyId: env.QWEATHER_KEY_ID,
    privateKeyPem: env.QWEATHER_PRIVATE_KEY_PEM,
    alg,
  });
  cached = { token, expiresAt: now + 15 * 60_000, key };
  return token;
}

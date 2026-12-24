/**
 * 推送令牌静态保护：KV 键只用 SHA-256，值在配置了密钥时用 AES-256-GCM 封装。
 *
 * `PUSH_TOKEN_ENCRYPTION_KEY` 格式（二选一）：
 *   1. 标准 Base64，解码后恰好 32 字节，直接作为 AES-256 密钥
 *   2. 任意其它非空字符串，取 UTF-8 的 SHA-256 摘要作为 32 字节密钥
 *
 * 密文格式：`enc:v1:<base64(iv 12 字节)>:<base64(ciphertext||tag)>`
 * 解密失败或密文被篡改时拒绝回退到明文。
 */

const ENC_PREFIX = 'enc:v1:';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array | null {
  try {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  } catch {
    return null;
  }
}

export function isEncryptedPushToken(value: string): boolean {
  return value.startsWith(ENC_PREFIX);
}

export async function derivePushEncryptionKey(secret: string): Promise<CryptoKey> {
  const trimmed = secret.trim();
  const decoded = /^[A-Za-z0-9+/]+={0,2}$/.test(trimmed) ? base64ToBytes(trimmed) : null;
  const raw = decoded?.length === 32
    ? decoded
    : new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(trimmed)));
  return crypto.subtle.importKey('raw', raw as BufferSource, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export async function encryptPushToken(token: string, secret: string): Promise<string> {
  const key = await derivePushEncryptionKey(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(token),
  ));
  return `${ENC_PREFIX}${bytesToBase64(iv)}:${bytesToBase64(cipher)}`;
}

export async function decryptPushToken(payload: string, secret: string): Promise<string> {
  if (!isEncryptedPushToken(payload)) throw new Error('push token is not encrypted');
  const parts = payload.slice(ENC_PREFIX.length).split(':');
  if (parts.length !== 2 || !parts[0] || !parts[1]) throw new Error('push token ciphertext is malformed');
  const iv = base64ToBytes(parts[0]);
  const cipher = base64ToBytes(parts[1]);
  if (!iv || iv.length !== 12 || !cipher || cipher.length < 17) throw new Error('push token ciphertext is malformed');
  const key = await derivePushEncryptionKey(secret);
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, cipher as BufferSource);
    return new TextDecoder().decode(plain);
  } catch {
    throw new Error('push token ciphertext is invalid');
  }
}

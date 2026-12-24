/**
 * 恒时比较：先把两侧都做成 SHA-256，再逐字节比较。
 * 长度不同时也不会提前返回，避免把密钥长度泄露给调用方。
 */
export async function sameSecret(offered: string, expected: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [left, right] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(offered)),
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
  ]);
  const a = new Uint8Array(left);
  const b = new Uint8Array(right);
  let diff = a.length ^ b.length;
  for (let index = 0; index < a.length; index += 1) {
    diff |= a[index]! ^ b[index]!;
  }
  return diff === 0;
}

export async function clientKeyAccepted(offered: string | null, expected: string | undefined): Promise<boolean> {
  if (!expected) return true;
  return sameSecret(offered ?? '', expected);
}

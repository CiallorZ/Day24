/**
 * 持久化：expo-sqlite 的 KV 层。
 * 一个文件两用 —— 设置项（zustand persist）与「上一条 ScreenBundle」离线快照。
 */
import Storage from 'expo-sqlite/kv-store';

export const kv = Storage;

export const KEYS = {
  settings: 'day24.settings.v1',
  snapshot: 'day24.snapshot.v1',
  pushToken: 'day24.push.token.v1',
  miPushRegistered: 'day24.push.mipush-registered.v1',
  upaCid: 'day24.push.upa.v1',
} as const;

export async function readJSON<T>(key: string): Promise<T | null> {
  try {
    const raw = await Storage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export async function writeJSON(key: string, value: unknown): Promise<void> {
  try {
    await Storage.setItem(key, JSON.stringify(value));
  } catch {
    /* 存储满了或权限问题：天气 App 不该因此崩溃 */
  }
}

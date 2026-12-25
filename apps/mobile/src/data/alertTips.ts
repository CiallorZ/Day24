import { KEYS, readJSON, writeJSON } from './storage';

const LIMIT = 40;

export async function readSeenAlertTips(): Promise<string[]> {
  return (await readJSON<string[]>(KEYS.alertTips)) ?? [];
}

export async function markAlertTipSeen(id: string): Promise<string[]> {
  const current = await readSeenAlertTips();
  if (current.includes(id)) return current;
  const next = [...current, id].slice(-LIMIT);
  await writeJSON(KEYS.alertTips, next);
  return next;
}

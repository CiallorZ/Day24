import type { Alert, ScreenBundle } from '@day24/contract';

export const MAIN_PAGE_ATTRIBUTION = '部分气象数据来自 彩云天气、和风天气';

const LEVEL_RANK: Record<Alert['level'], number> = {
  red: 4,
  orange: 3,
  yellow: 2,
  blue: 1,
  unknown: 0,
};

export type AlertTone = 'blue' | 'yellow' | 'orange' | 'red' | 'neutral';

export function isAlertActive(alert: Alert, now: Date): boolean {
  const issued = Date.parse(alert.issuedAt);
  if (!Number.isFinite(issued) || issued > now.getTime()) return false;
  if (!alert.expiresAt) return true;
  const expires = Date.parse(alert.expiresAt);
  return Number.isFinite(expires) ? expires > now.getTime() : true;
}

export function activeAlerts(alerts: ScreenBundle['alerts'], now: Date): Alert[] {
  return alerts.filter((alert) => isAlertActive(alert, now)).sort((a, b) =>
    LEVEL_RANK[b.level] - LEVEL_RANK[a.level] || Date.parse(b.issuedAt) - Date.parse(a.issuedAt),
  );
}

export function highestAlertLevel(alerts: ScreenBundle['alerts'], now: Date): Alert['level'] | null {
  return activeAlerts(alerts, now)[0]?.level ?? null;
}

export function alertTone(level: Alert['level'] | null): AlertTone {
  if (level === 'blue' || level === 'yellow' || level === 'orange' || level === 'red') return level;
  return 'neutral';
}

export function notificationStatus(count: number, stale: boolean, available?: boolean): string | null {
  if (stale) return count ? '以下为上次更新的预警，请刷新确认。' : '无法确认最新预警，请刷新天气。';
  if (count) return null;
  return available === false ? '暂时无法获取预警信息。' : '当前暂无生效的天气预警。';
}

export function notificationCenterLabel(count: number): string {
  if (count <= 0) return '通知中心';
  if (count === 1) return '通知中心，1 条天气预警';
  return `通知中心，${count} 条天气预警`;
}

/** 通知列表用短标题，避免“雷阵雨黄色预警示例”这类标题在窄行里挤成两行。 */
export function alertShortTitle(alert: Pick<Alert, 'title' | 'type'>): string {
  const raw = alert.title.trim().replace(/\s+/g, ' ');
  const type = alert.type.trim().replace(/\s+/g, ' ');
  // 英文公告标题常附带整段签发与到期时间，详情页保留原文。
  if (/\b(?:watch|warning|advisory|statement)$/i.test(type)) return type;
  if (!raw) return type || '天气预警';
  const cleaned = raw
    .replace(/[（(]?(?:示例|样例)[）)]?$/, '')
    .replace(/(?:蓝色|黄色|橙色|红色|未分级)?预警(?:信号)?$/, '')
    .replace(/[·:：\-\s]+$/, '')
    .trim();
  if (type && type.length <= 12 && !/预警|信号/.test(type)) return type;
  const phenomenon = cleaned.match(/暴雨|寒潮|寒冷|大风|雷电|雷阵雨|暴雪|道路结冰|高温|沙尘暴|沙尘|大雾|浓雾|雾|霾|台风|冰雹|霜冻|低温|雨雪|雨夹雪|大雪|中雨|小雨|大雨|强降水|降水/)?.[0];
  if (phenomenon) return phenomenon;
  return cleaned || type || raw;
}

/** 预警详情页眉与主标题：短标题做主标题，眉题避免与短标题重复同一气象现象。 */
export function alertDetailHeading(alert: Pick<Alert, 'title' | 'type' | 'level'>): { eyebrow: string; title: string } {
  const level = ({ blue: '蓝色', yellow: '黄色', orange: '橙色', red: '红色', unknown: '未分级' } as const)[alert.level];
  const title = alertShortTitle(alert);
  const kind = alert.type.trim().replace(/\s+/g, ' ').replace(/(?:蓝色|黄色|橙色|红色|未分级)?(?:预警|信号)+$/, '').trim();
  const eyebrow = kind && kind !== title ? `${level}预警 · ${kind}` : `${level}预警`;
  return { eyebrow, title };
}

/** 详情接口明确返回不存在时，不再用列表或快照中的旧摘要覆盖终态。 */
export function resolveAlertForDisplay(
  canLoadDetail: boolean,
  detailStatus: 'loading' | 'ready' | 'error',
  detailAlert: Alert | null,
  summary: Alert | undefined,
): Alert | null {
  if (canLoadDetail && detailStatus === 'ready') return detailAlert;
  return detailAlert ?? summary ?? null;
}

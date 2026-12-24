import type { Alert, ScreenBundle } from '@day24/contract';

export const ALERT_TIP_WINDOW_MS = 90 * 60_000;
export const MAIN_PAGE_ATTRIBUTION = '部分数据源来源于彩云天气、和风天气。';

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
  return alerts.filter((alert) => isAlertActive(alert, now));
}

export function highestAlertLevel(alerts: ScreenBundle['alerts'], now: Date): Alert['level'] | null {
  const active = activeAlerts(alerts, now);
  if (!active.length) return null;
  return active.reduce((best, alert) => (LEVEL_RANK[alert.level] > LEVEL_RANK[best] ? alert.level : best), active[0]!.level);
}

export function alertTone(level: Alert['level'] | null): AlertTone {
  if (level === 'blue' || level === 'yellow' || level === 'orange' || level === 'red') return level;
  return 'neutral';
}

export function isNearIssueTime(alert: Alert, now: Date, windowMs = ALERT_TIP_WINDOW_MS): boolean {
  const issued = Date.parse(alert.issuedAt);
  if (!Number.isFinite(issued)) return false;
  return Math.abs(now.getTime() - issued) <= windowMs;
}

/** 临近发布时间，或尚未看过的新生效预警，才弹出轻提示。 */
export function alertsForIssueTip(
  alerts: ScreenBundle['alerts'],
  now: Date,
  seenIds: ReadonlySet<string>,
): Alert[] {
  return activeAlerts(alerts, now).filter((alert) => {
    if (seenIds.has(alert.id)) return false;
    return isNearIssueTime(alert, now) || !seenIds.has(alert.id);
  });
}

export function pickIssueTip(alerts: ScreenBundle['alerts'], now: Date, seenIds: ReadonlySet<string>): Alert | null {
  const candidates = alertsForIssueTip(alerts, now, seenIds);
  if (!candidates.length) return null;
  return candidates.reduce((best, alert) => (LEVEL_RANK[alert.level] > LEVEL_RANK[best.level] ? alert : best));
}

export function notificationCenterLabel(count: number): string {
  if (count <= 0) return '通知中心';
  if (count === 1) return '通知中心，1 条天气预警';
  return `通知中心，${count} 条天气预警`;
}

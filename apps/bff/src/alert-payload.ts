import type { Alert, ScreenBundle } from '@day24/contract';

/**
 * 一屏响应里的预警正文上限。纽约 9 条 NWS 预警的完整 description+instruction
 * 会把 gzip 顶过 6 KB；列表与详情预览保留足够原文，全文走 /v1/alert。
 */
export const SCREEN_ALERT_DESCRIPTION_MAX = 480;

export function compactAlertDescription(description: string, max = SCREEN_ALERT_DESCRIPTION_MAX): string {
  if (description.length <= max) return description;
  return `${description.slice(0, max).trimEnd()}…`;
}

export function compactAlert(alert: Alert): Alert {
  const description = compactAlertDescription(alert.description);
  return description === alert.description ? alert : { ...alert, description };
}

export function compactScreenBundle(bundle: ScreenBundle): ScreenBundle {
  if (!bundle.alerts.length) return bundle;
  const alerts = bundle.alerts.map(compactAlert);
  return alerts.every((alert, index) => alert === bundle.alerts[index]) ? bundle : { ...bundle, alerts };
}

export function findAlert(bundle: ScreenBundle, id: string): Alert | undefined {
  return bundle.alerts.find((alert) => alert.id === id);
}

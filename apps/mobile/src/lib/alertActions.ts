import type { ScreenBundle } from '@day24/contract';

export function alertToolbarAction(
  alerts: ScreenBundle['alerts'],
  open: () => void,
): { icon: 'bell'; label: string; onPress: () => void } | null {
  if (!alerts.length) return null;
  return { icon: 'bell', label: '天气预警', onPress: open };
}

export function openAlertTarget(alerts: ScreenBundle['alerts']): { kind: 'list' } | { kind: 'detail'; id: string } | null {
  if (alerts.length > 1) return { kind: 'list' };
  if (alerts[0]) return { kind: 'detail', id: alerts[0].id };
  return null;
}

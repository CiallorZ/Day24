import { notificationCenterLabel } from './alertCenter';
import type { ScreenBundle } from '@day24/contract';

export function alertToolbarAction(
  alerts: ScreenBundle['alerts'],
  open: () => void,
): { icon: 'bell'; label: string; onPress: () => void } {
  return { icon: 'bell', label: notificationCenterLabel(alerts.length), onPress: open };
}

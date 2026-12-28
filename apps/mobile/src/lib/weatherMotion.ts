/** Pure, deterministic motion geometry for the composited weather scene. */
import type { WeatherCode } from '@day24/contract';

export type PrecipitationKind = 'none' | 'drizzle' | 'rain' | 'snow' | 'sleet';

export function weatherParticleDensity(condition: WeatherCode): number {
  if (condition === 'drizzle') return 14;
  if (condition === 'thunder' || condition === 'heavyRain') return 40;
  if (condition === 'heavySnow') return 38;
  if (condition === 'snow') return 23;
  return 26;
}

export function precipitationPose(
  phase: number,
  kind: PrecipitationKind,
  near = false,
): { x: number; y: number; rotation: number } {
  'worklet';
  const p = Number.isFinite(phase) ? phase : 0;
  const angle = p * Math.PI * 2 + (near ? Math.PI * 0.72 : 0);
  const snowy = kind === 'snow' || kind === 'sleet';
  return {
    x: snowy ? Math.sin(angle) * (near ? 13 : 9) : 0,
    y: (p - 1) * 120,
    rotation: snowy && near ? Math.sin(angle + Math.PI * 0.35) * 1.2 : 0,
  };
}

export function cloudFrontPose(phase: number): { x: number; y: number } {
  'worklet';
  const angle = (Number.isFinite(phase) ? phase : 0) * Math.PI * 2;
  return { x: Math.sin(angle + Math.PI * 0.28) * 7, y: Math.cos(angle) * 4 };
}

export function starOpacity(phase: number, alternate = false): number {
  'worklet';
  const angle = (Number.isFinite(phase) ? phase : 0) * Math.PI * 2 + (alternate ? Math.PI * 0.8 : 0);
  return 0.68 + 0.24 * (0.5 + 0.5 * Math.sin(angle));
}

/** 光芒每圈只转过一个重复扇区，循环首尾无跳变。 */
export function sunlightPose(phase: number) {
  'worklet';
  const p = Number.isFinite(phase) ? phase : 0;
  const angle = p * Math.PI * 2;
  return { turn: p * 45, scale: 1 + Math.sin(angle) * 0.045, opacity: 0.78 + Math.cos(angle) * 0.16 };
}

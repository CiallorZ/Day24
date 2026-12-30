import type { WeatherCode } from '@day24/contract';
import { weatherParticles } from '@day24/core';
import { motion } from '@/design/tokens';

export type PrecipitationKind = 'none' | 'drizzle' | 'rain' | 'snow' | 'sleet';

const profiles = {
  clear: { sky: 'clear', precipitation: 'none', duration: motion.duration.weatherSun, glow: 1 },
  clearNight: { sky: 'clear', precipitation: 'none', duration: motion.duration.weatherNight, glow: 0.3 },
  partlyCloudy: { sky: 'broken', precipitation: 'none', duration: motion.duration.weatherCloud, glow: 1 },
  cloudy: { sky: 'cloud', precipitation: 'none', duration: motion.duration.weatherCloud, glow: 0.25 },
  overcast: { sky: 'cloud', precipitation: 'none', duration: motion.duration.weatherCloud, glow: 0.25 },
  fog: { sky: 'fog', precipitation: 'none', duration: motion.duration.weatherFog, glow: 0.3 },
  drizzle: { sky: 'cloud', precipitation: 'drizzle', duration: motion.duration.weatherDrizzle, glow: 0.35 },
  rain: { sky: 'cloud', precipitation: 'rain', duration: motion.duration.weatherRain, glow: 0.35 },
  thunder: { sky: 'storm', precipitation: 'rain', duration: motion.duration.weatherRain, glow: 0.45 },
  snow: { sky: 'cloud', precipitation: 'snow', duration: motion.duration.weatherSnow, glow: 0.3 },
  sleet: { sky: 'cloud', precipitation: 'sleet', duration: motion.duration.weatherDrizzle, glow: 0.3 },
  windy: { sky: 'wind', precipitation: 'none', duration: motion.duration.weatherWind, glow: 0.25 },
  haze: { sky: 'haze', precipitation: 'none', duration: motion.duration.weatherFog, glow: 0.3 },
  dust: { sky: 'dust', precipitation: 'none', duration: motion.duration.weatherWind, glow: 0.3 },
  heavyRain: { sky: 'storm', precipitation: 'rain', duration: Math.round(motion.duration.weatherRain * 0.72), glow: 0.35 },
  heavySnow: { sky: 'cloud', precipitation: 'snow', duration: Math.round(motion.duration.weatherSnow * 0.82), glow: 0.3 },
  unknown: { sky: 'none', precipitation: 'none', duration: motion.duration.weatherCloud, glow: 0.3 },
} as const satisfies Record<WeatherCode, { sky: string; precipitation: PrecipitationKind; duration: number; glow: number }>;

export const weatherGlow = (condition: WeatherCode, isNight = condition === 'clearNight') => {
  const { sky, glow } = profiles[condition];
  return sky === 'clear' || sky === 'broken' ? isNight ? 0.30 : 1 : glow;
};

// 昼夜取自城市日照，未传入时沿用天气码。外观只影响调色。
export function weatherScene(condition: WeatherCode, isNight = condition === 'clearNight') {
  const profile = profiles[condition];
  const wet = profile.precipitation !== 'none';
  const open = profile.sky === 'clear' || profile.sky === 'broken';
  const veil = profile.sky === 'haze' || profile.sky === 'fog' || profile.sky === 'dust';
  return {
    ...profile, glow: weatherGlow(condition, isNight), condition, isNight, wet, open, veil,
    // 远景的位移只取决于天气。晴夜月轮保持稳定，雾层舒展，风沙横向掠过。
    drift: profile.sky === 'clear' ? (isNight ? 2 : 6)
      : profile.sky === 'wind' || profile.sky === 'dust' ? 22
      : veil ? 14 : profile.sky === 'storm' ? 16 : condition === 'overcast' ? 7 : 11,
    skyDuration: wet ? motion.duration.weatherCloud
      : profile.sky === 'clear' ? (isNight ? motion.duration.weatherNight : motion.duration.weatherSun)
      : profile.duration,
  };
}

export type WeatherScene = ReturnType<typeof weatherScene>;

export function weatherParticleDensity(condition: WeatherCode): number {
  if (condition === 'drizzle') return 20;
  if (condition === 'thunder') return 60;
  if (condition === 'heavyRain') return 52;
  if (condition === 'heavySnow') return 44;
  if (condition === 'snow' || condition === 'sleet') return 30;
  return condition === 'rain' ? 40 : 0;
}

export const SCENE_WIDTH = 290;
export const SCENE_HEIGHT = 240;
export const TILE_HEIGHT = 120;
export const FALL_MARGIN = 32;

// 雨丝的方向、相邻副本的横移和动画共用一个斜率，避免斜雨在循环处横跳。
export function rainSlope(condition: WeatherCode) {
  if (condition === 'thunder' || condition === 'heavyRain') return 0.38;
  if (condition === 'rain') return 0.2;
  return condition === 'drizzle' ? 0.1 : 0;
}

export function precipitationPaths(condition: WeatherCode, near: boolean) {
  const kind = profiles[condition].precipitation;
  const slope = rainSlope(condition);
  // 末片雨丝在进入可见区域前就会被 SVG 自身裁剪，给最左侧的斜雨保留横向余量。
  const inset = Math.max(53, Math.ceil(slope * TILE_HEIGHT * 1.5) + 2);
  const length = kind === 'drizzle' ? 7 : slope > 0.3 ? 20 : 13;
  const particles = weatherParticles(weatherParticleDensity(condition), 2026)
    .filter((_, index) => (index % 3 === 0) === near);
  let rain = '';
  let snow = '';
  // 预先合并同材质粒子，雨雪各只需一条路径。上下留出完整雨丝的长度。
  for (const [index, p] of particles.entries()) {
    const flake = kind === 'snow' || (kind === 'sleet' && index % 2 === 0);
    for (let tile = -1; tile <= 2; tile++) {
      const y = (tile + p.y) * TILE_HEIGHT;
      if (y < -FALL_MARGIN || y > 2 * TILE_HEIGHT + FALL_MARGIN) continue;
      const x = inset + p.x * (SCENE_WIDTH - inset * 2) + slope * (TILE_HEIGHT / 2 - y);
      const start = `M${x.toFixed(1)} ${y.toFixed(1)}`;
      if (flake) {
        const radius = (condition === 'heavySnow' ? 3.3 : 2.6) * p.size * (near ? 1.3 : 0.72);
        const r = radius.toFixed(1);
        const d = (2 * Number(r)).toFixed(1);
        snow += `${start}a${r} ${r} 0 1 0 ${d} 0a${r} ${r} 0 1 0 -${d} 0Z`;
      } else {
        const dy = length * p.size * (near ? 1.12 : 0.7);
        rain += `${start}l${(-dy * slope).toFixed(1)} ${dy.toFixed(1)}`;
      }
    }
  }
  return { rain, snow };
}

/** 暂停后恢复到原相位，避免重新开始或逐次缩短周期。 */
export function cycleStart(phase: number) {
  'worklet';
  return Number.isFinite(phase) ? phase - Math.floor(phase) : 0;
}

export function precipitationPose(
  phase: number,
  kind: PrecipitationKind,
  near = false,
  slope = 0,
) {
  'worklet';
  const p = Number.isFinite(phase) ? phase : 0;
  const angle = p * Math.PI * 2 + (near ? Math.PI * 0.72 : 0);
  const snowy = kind === 'snow' || kind === 'sleet';
  const y = (p - 1) * TILE_HEIGHT;
  return {
    x: snowy ? Math.sin(angle) * (near ? 13 : 9) : -slope * y,
    y,
  };
}

export function cloudFrontPose(phase: number): { x: number; y: number } {
  'worklet';
  const angle = (Number.isFinite(phase) ? phase : 0) * Math.PI * 2;
  return { x: Math.sin(angle + Math.PI * 0.28) * 7, y: Math.cos(angle) * 4 };
}

export function sunlightPose(phase: number, pulse = 0) {
  'worklet';
  const angle = (Number.isFinite(phase) ? phase : 0) * Math.PI * 2;
  return {
    scale: 1 + Math.sin(angle) * 0.022 + pulse * 0.065,
    opacity: 0.86 + Math.cos(angle) * 0.065 + pulse * 0.07,
  };
}

// 只照亮一小片云心，自动雷光每个云周期出现一次。
export function lightningOpacity(phase: number) {
  'worklet';
  const t = Math.min(1, Math.abs(phase - 0.62) / 0.009);
  const flash = 0.5 + 0.5 * Math.cos(t * Math.PI);
  return flash * 0.6;
}

// 风推动远处云层，近处雾气逆向错开。二次谐波使回转处仍有轻微升降。
export function skyDrift(phase: number, pulse: number, distance: number) {
  'worklet';
  const a = phase * Math.PI * 2;
  return {
    x: distance * (Math.sin(a) - pulse * 0.85),
    y: Math.min(2.6, distance * 0.24) * (Math.sin(a * 2 + 0.62) - pulse * 1.6),
    scale: 1 + 0.009 * Math.cos(a) + pulse * 0.016,
  };
}

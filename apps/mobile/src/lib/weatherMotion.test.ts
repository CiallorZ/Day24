/// <reference types="jest" />
import { WeatherCode } from '@day24/contract';
import {
  cloudFrontPose, cycleStart, skyDrift, scatteredLight, lightningOpacity, precipitationPaths, precipitationPose, rainSlope, SCENE_WIDTH, starOpacity,
  sunlightPose, TILE_HEIGHT, weatherGlow, weatherParticleDensity, weatherScene,
} from './weatherMotion';

test('降水密度区分细雨、暴雨与强降雪', () => {
  expect(weatherParticleDensity('drizzle')).toBeLessThan(weatherParticleDensity('rain'));
  expect(weatherParticleDensity('heavyRain')).toBeGreaterThan(weatherParticleDensity('rain'));
  expect(weatherParticleDensity('heavySnow')).toBeGreaterThan(weatherParticleDensity('snow'));
});

test('雪的前后景错位漂移，循环边界保持连续', () => {
  const far = precipitationPose(0.4, 'snow');
  const near = precipitationPose(0.4, 'snow', true);
  expect(near.x).not.toBe(far.x);
  expect(near.y).toBe(far.y);
  expect(precipitationPose(0, 'snow').x).toBeCloseTo(precipitationPose(1, 'snow').x, 8);
  expect(precipitationPose(1, 'rain').y).toBe(0);
  expect(precipitationPose(Number.NaN, 'rain').y).toBe(-120);
});

test('云前缘与晴夜星光只做克制的周期变化', () => {
  expect(cloudFrontPose(0).x).toBeCloseTo(cloudFrontPose(1).x, 8);
  expect(cloudFrontPose(0).y).toBeCloseTo(cloudFrontPose(1).y, 8);
  expect(Math.abs(cloudFrontPose(0.25).x)).toBeLessThanOrEqual(7);
  expect(starOpacity(0)).toBeCloseTo(starOpacity(1), 8);
  expect(starOpacity(0.25)).toBeGreaterThanOrEqual(0.68);
  expect(starOpacity(0.25)).toBeLessThanOrEqual(0.92);
});

test('日晕在完整周期内连续，点击扩大光晕', () => {
  expect(sunlightPose(0, 1).scale).toBeGreaterThan(sunlightPose(0).scale);
  expect(sunlightPose(1).scale).toBeCloseTo(sunlightPose(0).scale);
  expect(sunlightPose(1).opacity).toBeCloseTo(sunlightPose(0).opacity);
  expect(sunlightPose(0.25).scale).toBeGreaterThan(1);
  expect(sunlightPose(NaN)).toEqual(sunlightPose(0));
});

test('所有天气码沿用原有昼夜语义，明确指定昼夜时以城市为准', () => {
  for (const code of WeatherCode.options) {
    expect(weatherScene(code).isNight).toBe(code === 'clearNight');
    expect(weatherScene(code, true).isNight).toBe(true);
    expect(weatherScene(code, false).isNight).toBe(false);
    expect(weatherScene(code).wet).toBe(weatherParticleDensity(code) > 0);
    expect(weatherGlow(code)).toBeGreaterThanOrEqual(0);
    expect(weatherGlow(code)).toBeLessThanOrEqual(1);
  }
  expect(weatherScene('clear', true).skyDuration).toBe(weatherScene('clearNight').skyDuration);
  expect(weatherScene('heavyRain').duration).toBeLessThan(weatherScene('rain').duration);
  expect(weatherScene('heavySnow').duration).toBeLessThan(weatherScene('snow').duration);
});

test('前后两层的斜雨都沿着雨丝方向无缝接续', () => {
  for (const code of ['drizzle', 'rain', 'heavyRain', 'thunder'] as const) {
    const slope = rainSlope(code);
    for (const near of [true, false]) {
      const { rain, snow } = precipitationPaths(code, near);
      expect(snow).toBe('');
      const points = [...rain.matchAll(/M(-?[\d.]+) (-?[\d.]+)l/g)];
      for (const [_, x, y] of points) {
        const tip = Number(x) - slope * (2 * TILE_HEIGHT - Number(y));
        expect(Math.min(Number(x), tip)).toBeGreaterThan(0);
        expect(Number(x)).toBeLessThan(SCENE_WIDTH);
      }
      const start = precipitationPose(0, weatherScene(code).precipitation, near, slope);
      const end = precipitationPose(1, weatherScene(code).precipitation, near, slope);
      const visible = points.filter(p => Number(p[2]) >= 0 && Number(p[2]) < TILE_HEIGHT);
      expect(visible.length).toBeGreaterThan(0);
      for (const p of visible) {
        expect(points.some(q => Math.abs(Number(q[2]) + start.y - Number(p[2]) - end.y) < 0.11
          && Math.abs(Number(q[1]) + start.x - Number(p[1]) - end.x) < 0.11)).toBe(true);
      }
    }
  }
});

test('雨夹雪在每个景深都保留两种粒子，普通雪没有雨丝', () => {
  for (const near of [true, false]) {
    const mixed = precipitationPaths('sleet', near);
    expect(mixed.rain).toContain('l');
    expect(mixed.snow).toContain('a');
    expect(precipitationPaths('snow', near).rain).toBe('');
    expect(precipitationPaths('clear', near)).toEqual({ rain: '', snow: '' });
  }
});

test('雷光只在局部时段亮起，点击和自动雷光叠加时也不超限', () => {
  expect(lightningOpacity(0, 0)).toBe(lightningOpacity(1, 0));
  expect(lightningOpacity(0.62, 0)).toBeGreaterThan(lightningOpacity(0, 0));
  expect(lightningOpacity(0, 1)).toBeGreaterThan(lightningOpacity(0, 0));
  expect(lightningOpacity(0.62, 1)).toBeLessThanOrEqual(1);
});

test('云层位移与散射光闭环，轻点能增强光感且不超出透明度范围', () => {
  for (const pulse of [0, 0.5, 1]) {
    const start = skyDrift(0, pulse, 12);
    const end = skyDrift(1, pulse, 12);
    expect(start.x).toBeCloseTo(end.x, 7);
    expect(start.y).toBeCloseTo(end.y, 7);
    expect(start.scale).toBeCloseTo(end.scale, 7);
    expect(scatteredLight(0, pulse).opacity).toBeCloseTo(scatteredLight(1, pulse).opacity, 7);
    for (let i = 0; i <= 60; i++) {
      const sky = skyDrift(i / 60, pulse, 12);
      const light = scatteredLight(i / 60, pulse);
      expect(sky.scale).toBeGreaterThan(0.97);
      expect(sky.scale).toBeLessThan(1.07);
      expect(light.opacity).toBeGreaterThan(0);
      expect(light.opacity).toBeLessThanOrEqual(1);
    }
  }
  expect(scatteredLight(0.25, 1).opacity).toBeGreaterThan(scatteredLight(0.25, 0).opacity);
});

test('退到后台再恢复时沿用暂停相位，雨丝和雷光可跨周期连续播放', () => {
  for (const pause of [0, 0.12, 0.62, 0.91, 1.64]) {
    const start = cycleStart(pause);
    const end = cycleStart(start + 1);
    expect(start).toBeCloseTo(end, 7);
    expect(precipitationPose(start, 'rain', true, 0.2).y).toBeCloseTo(precipitationPose(end, 'rain', true, 0.2).y, 7);
    expect(lightningOpacity(start, 0)).toBeCloseTo(lightningOpacity(end, 0), 7);
  }
  expect(cycleStart(Number.NaN)).toBe(0);
});

test('全周期日轮保持稳定，雷光仅在云内短暂亮起，夜空比风沙平缓', () => {
  for (let tick = 0; tick <= 120; tick++) {
    const p = tick / 120;
    expect(sunlightPose(p, 1).scale).toBeLessThan(1.09);
    expect(sunlightPose(p).scale).toBeGreaterThan(0.97);
    expect(sunlightPose(p, 1).opacity).toBeLessThanOrEqual(1);
    if (Math.abs(p - 0.62) >= 0.046) expect(lightningOpacity(p, 0)).toBe(0);
  }
  expect(weatherScene('clearNight').drift).toBeLessThan(weatherScene('clear').drift);
  expect(weatherScene('overcast').drift).toBeLessThan(weatherScene('cloudy').drift);
  expect(weatherScene('cloudy').drift).toBeLessThan(weatherScene('windy').drift);
});

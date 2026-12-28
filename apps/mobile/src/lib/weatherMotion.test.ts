/// <reference types="jest" />
import { sunlightPose, cloudFrontPose, precipitationPose, starOpacity, weatherParticleDensity } from './weatherMotion';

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
  expect(near.rotation).not.toBe(0);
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

test('日晕在完整周期内连续，光线每八分之一圈重复', () => {
  expect(sunlightPose(1).turn - sunlightPose(0).turn).toBe(45);
  expect(sunlightPose(1).scale).toBeCloseTo(sunlightPose(0).scale);
  expect(sunlightPose(1).opacity).toBeCloseTo(sunlightPose(0).opacity);
  expect(sunlightPose(0.25).scale).toBeGreaterThan(1);
  expect(sunlightPose(NaN)).toEqual(sunlightPose(0));
});

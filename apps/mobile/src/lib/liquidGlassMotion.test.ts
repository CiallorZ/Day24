/// <reference types="jest" />
import {
  clampOverdrag,
  concentricRadii,
  leanTowardFinger,
  pressGrowthPx,
  pressScaleForSize,
  rubberBand,
  specularRadius,
  springFromResponse,
  lgSpring,
} from './liquidGlassMotion';

test('response/damping 换成 Reanimated 弹簧物理量', () => {
  const spring = springFromResponse(0.4, 0.375);
  const omega = (2 * Math.PI) / 0.4;
  expect(spring.mass).toBe(1);
  expect(spring.stiffness).toBeCloseTo(omega * omega, 6);
  expect(spring.damping).toBeCloseTo(2 * 0.375 * omega, 6);
});

test('按压缩放是放大而不是缩小', () => {
  expect(pressScaleForSize(44)).toBeGreaterThan(1);
  expect(pressGrowthPx(44)).toBeCloseTo(3.52);
  expect(pressGrowthPx(120)).toBe(6);
});

test('指尖高光半径按短边收敛', () => {
  expect(specularRadius(40)).toBeCloseTo(30, 6);
  expect(specularRadius(200)).toBe(80);
});

test('菜单同心圆角：内圆角 = 行高 × 0.524，外圆角 = 内圆角 + padding', () => {
  const radii = concentricRadii(42, 10);
  expect(radii.inner).toBeCloseTo(42 * 0.524, 6);
  expect(radii.outer).toBeCloseTo(radii.inner + 10, 6);
});

test('过拖被夹在 12pt 以内', () => {
  expect(clampOverdrag(40)).toBe(12);
  expect(clampOverdrag(-40)).toBe(-12);
  expect(Math.abs(rubberBand(40))).toBeLessThanOrEqual(24);
  expect(Math.abs(leanTowardFinger(80))).toBeLessThanOrEqual(12);
});

test('非有限尺寸与位移被收敛，弹簧仍可在 worklet 侧调用', () => {
  expect(clampOverdrag(Number.NaN)).toBe(0);
  expect(Number.isFinite(rubberBand(Number.POSITIVE_INFINITY))).toBe(true);
  expect(pressScaleForSize(Number.NaN)).toBeGreaterThan(1);
  expect(lgSpring('lensMove').stiffness).toBeGreaterThan(0);
});

test('跟手位移从按下位置计算，大胶囊内滑动不移动整个按钮', () => {
  expect(leanTowardFinger(40, 160, 60)).toBe(0);
  expect(leanTowardFinger(-70, 160, 60)).toBeLessThan(0);
  expect(leanTowardFinger(1000, 44)).toBeLessThan(11);
  expect(lgSpring('lensMove').stiffness).toBeCloseTo(196, 0);
});

/// <reference types="jest" />
import { canReuseScreenPlaceholder } from './screenQueryPlaceholder';

const base = ['screen', 'beijing', '39.900', '116.400', 'metric', 'cn', 48, 7] as const;

test('仅单位或 AQI 标准变化时复用占位数据', () => {
  expect(canReuseScreenPlaceholder(base, [...base.slice(0, 4), 'imperial', 'us', 48, 7])).toBe(true);
});

test('城市、坐标或时间窗口变化时拒绝复用', () => {
  expect(canReuseScreenPlaceholder(base, ['screen', 'shanghai', '31.230', '121.470', 'metric', 'cn', 48, 7])).toBe(false);
  expect(canReuseScreenPlaceholder(base, ['screen', 'beijing', '39.901', '116.400', 'metric', 'cn', 48, 7])).toBe(false);
  expect(canReuseScreenPlaceholder(base, [...base.slice(0, 6), 24, 7])).toBe(false);
});

test('mock 预览场景必须完全一致，避免串用其他示例天气', () => {
  const thunder = [...base, 'mock', 'thunder', 0];
  expect(canReuseScreenPlaceholder(thunder, [...base.slice(0, 4), 'imperial', 'us', 48, 7, 'mock', 'thunder', 0])).toBe(true);
  expect(canReuseScreenPlaceholder(thunder, [...base, 'mock', 'rain', 0])).toBe(false);
  expect(canReuseScreenPlaceholder(thunder, base)).toBe(false);
});

test('无效或过短的查询键不复用', () => {
  expect(canReuseScreenPlaceholder(undefined, base)).toBe(false);
  expect(canReuseScreenPlaceholder(['screen'], base)).toBe(false);
  expect(canReuseScreenPlaceholder(['other', ...base.slice(1)], base)).toBe(false);
});

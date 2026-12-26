import { hourAtX, hourTicks } from './hourAxis';

test('scrubbing follows the inset plot and clamps outside either edge', () => {
  expect([-5, 10, 110, 240, 280].map(x => hourAtX(x, 250, 24))).toEqual([0, 0, 10, 23, 23]);
  expect(hourAtX(10, 8, 1)).toBe(0);
});

test('axis preserves endpoints and adapts to text and short series', () => {
  expect(hourTicks(24, 317, 1, false)).toEqual([0, 6, 12, 18, 23]);
  expect(hourTicks(24, 317, 1, true)).toEqual([0, 12, 23]);
  expect(hourTicks(24, 317, 2, false)).toEqual([0, 23]);
  expect(hourTicks(2, 500, 1, false)).toEqual([0, 1]);
  expect(hourTicks(1, 500, 1, false)).toEqual([]);
  expect(hourTicks(24, 120, 2, true)).toEqual([]);
});

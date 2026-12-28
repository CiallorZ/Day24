/// <reference types="jest" />
import { act } from 'react';
import { useNow } from './now';

const { createRoot } = jest.requireActual('test-renderer');

test('在 07:24:59.900 打开页面，100 毫秒后与系统同时跳分', async () => {
  jest.useFakeTimers();
  const start = Date.parse('2026-12-28T07:24:59.900+08:00');
  jest.setSystemTime(start);
  let current = 0;
  function Clock() {
    current = useNow().getTime();
    return null;
  }
  const root = createRoot();
  try {
    await act(async () => root.render(<Clock />));
    expect(current).toBe(start);
    await act(async () => { jest.advanceTimersByTime(100); });
    expect(current).toBe(start + 100);
    await act(async () => { jest.advanceTimersByTime(30000); });
    expect(current).toBe(start + 30100);
  } finally {
    await act(async () => root.unmount());
    jest.useRealTimers();
  }
});

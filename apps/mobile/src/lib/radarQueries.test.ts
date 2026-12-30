/// <reference types="jest" />
import { act, createElement } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { loadRadarLayer } from './radarCache';
import { RADAR_HOST, radarPlan } from './radar';
import { useRadarActive, useRadarViewport } from './radarQueries';

jest.mock('expo-router', () => ({ useIsFocused: () => true }));
jest.mock('./radarCache', () => ({ loadRadarLayer: jest.fn() }));

const { createRoot } = jest.requireActual('test-renderer');
const load = jest.mocked(loadRadarLayer);
const now = Math.floor(Date.now() / 1000);
const frames = [now - 1800, now].map(time => ({ time, path: '/v2/radar/' + time }));

afterEach(() => {
  jest.restoreAllMocks();
  load.mockReset();
});

test.each(['local', 'none'] as const)('预览与详情共用在途请求和合成结果，重进不再加载，覆盖状态 %s', async coverage => {
  const client = new QueryClient();
  const root = createRoot();
  const feed = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
    ok: true, json: async () => ({ host: RADAR_HOST, radar: { past: frames } }),
  } as Response);
  const image = {} as Awaited<ReturnType<typeof loadRadarLayer>>['image'];
  load.mockImplementation(async (_, layer) => ({
    image, expires: Date.now() + 60_000, coverage: layer === 'coverage' ? coverage : undefined,
  }));
  let visibleMap: typeof image | undefined;
  function Consumer({ active, target }: { active: boolean; target?: number }) {
    const viewport = useRadarViewport(23.02, 113.12, 7, active, target);
    visibleMap = viewport.base.data?.image;
    return null;
  }
  const render = async (keys: string[], active = true, target?: number) => {
    await act(async () => root.render(createElement(QueryClientProvider, { client },
      ...keys.map(key => createElement(Consumer, { key, active, target })))));
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 15)); });
  };
  try {
    await render(['preview'], false);
    expect(load).not.toHaveBeenCalled();
    expect(feed).not.toHaveBeenCalled();
    await render(['preview', 'detail']);
    await render(['preview']);
    await render(['detail']);
    expect(visibleMap).toBe(image);
    const region = radarPlan(23.02, 113.12, 7, 'base').region;
    expect(client.getQueryData(['rainviewer', 'layer', region, 'base'])).toMatchObject({ image });
    expect(feed).toHaveBeenCalledTimes(1);
    expect(load.mock.calls.map(([plan]) => plan.id)).toEqual(
      coverage === 'none' ? ['base', 'coverage'] : ['base', 'coverage', frames[1]!.path]);
    await render(['detail'], true, frames[0]!.time * 1000);
    expect(load.mock.calls.map(([plan]) => plan.id)).toEqual(
      coverage === 'none' ? ['base', 'coverage'] : ['base', 'coverage', frames[1]!.path, frames[0]!.path]);
  } finally {
    await act(async () => root.unmount());
    client.clear();
  }
});

test('应用退后台取消雷达请求，回前台恢复，卸载移除监听', async () => {
  const client = new QueryClient();
  const cancel = jest.spyOn(client, 'cancelQueries');
  const remove = jest.fn();
  let change!: (status: AppStateStatus) => void;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, listener) => {
    change = listener;
    return { remove };
  });
  const root = createRoot();
  let active = false;
  function Consumer() {
    active = useRadarActive();
    return null;
  }
  await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(Consumer))));
  await act(async () => change('background'));
  expect(active).toBe(false);
  expect(cancel).toHaveBeenCalledWith({ queryKey: ['rainviewer'] });
  await act(async () => change('active'));
  expect(active).toBe(true);
  await act(async () => root.unmount());
  expect(remove).toHaveBeenCalledTimes(1);
  client.clear();
});

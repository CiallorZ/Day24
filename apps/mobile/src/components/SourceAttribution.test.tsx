/// <reference types="jest" />
import { act } from 'react';
import { StyleSheet } from 'react-native';
import { MAIN_PAGE_ATTRIBUTION } from '@/lib/alertCenter';
import { SourceAttribution } from './SourceAttribution';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('../../assets/847764912.jpg', () => ({ uri: 'caiyun' }));
jest.mock('../../assets/1461458147.jpg', () => ({ uri: 'qweather' }));
const { createRoot } = jest.requireActual('test-renderer');

test('页脚按顺序同排展示两枚官方图标和品牌，整行只提供一个来源入口', async () => {
  const renderer = createRoot();
  await act(async () => renderer.render(<SourceAttribution prefix="08:15 更新" />));
  const links = renderer.container.queryAll((item: { props: { accessibilityRole?: string } }) =>
    item.props.accessibilityRole === 'link');
  expect(links).toHaveLength(1);
  const row = links[0];
  expect(row.props.accessibilityLabel).toBe(MAIN_PAGE_ATTRIBUTION);
  expect(StyleSheet.flatten(row.props.style).flexDirection).toBe('row');
  expect(row.children.map((node: { children: string[]; props: { source?: { uri: string } } }) =>
    node.props.source?.uri ?? node.children[0])).toEqual(['部分气象数据来自', 'caiyun', '彩云天气、', 'qweather', '和风天气']);
  const labels = row.queryAll((item: { props: { adjustsFontSizeToFit?: boolean } }) => item.props.adjustsFontSizeToFit);
  expect(labels).toHaveLength(3);
  for (const label of labels) {
    expect(label.props.numberOfLines).toBe(1);
    expect(StyleSheet.flatten(label.props.style).flexShrink).toBe(1);
  }
  const logos = row.queryAll((item: { props: { source?: unknown } }) => item.props.source !== undefined);
  expect(logos).toHaveLength(2);
  for (const logo of logos) expect(logo.props.accessible).toBe(false);
  await act(async () => row.props.onClick());
  expect(mockPush).toHaveBeenCalledTimes(1);
  expect(mockPush).toHaveBeenCalledWith('/debug');
  await act(async () => renderer.unmount());
});

/**
 * 小米澎湃 OS 大屏适配的纯布局规则。
 * 使用当前窗口而非物理屏幕尺寸，分屏、浮窗和折叠屏流转会走同一套计算。
 */
export type AdaptiveInsets = { top: number; right: number; bottom: number; left: number };
export type WindowClass = 'compact' | 'medium' | 'expanded';

export type AdaptiveLayout = {
  windowClass: WindowClass;
  navigation: 'bar' | 'rail';
  railWidth: number;
  contentWidth: number;
  availableHeight: number;
  fontScale: number;
  readingWidth: number;
  columns: 1 | 2;
  shortLandscape: boolean;
};

export const NAVIGATION_RAIL_WIDTH = 88;
export const EXPANDED_CONTENT_MAX_WIDTH = 1080;
export const READING_MAX_WIDTH = 640;
export const SHEET_MAX_WIDTH = 560;
export const COMPONENT_MAX_WIDTH = 560;

export type AdaptiveLayoutOptions = {
  /** Only routes that actually render the primary rail reserve its width. */
  navigationRail?: boolean;
};

export function adaptiveLayout(
  width: number,
  height: number,
  insets: AdaptiveInsets = { top: 0, right: 0, bottom: 0, left: 0 },
  fontScale = 1,
  options: AdaptiveLayoutOptions = {},
): AdaptiveLayout {
  const safeWidth = Math.max(0, width);
  const safeHeight = Math.max(0, height);
  const availableWidth = Math.max(0, safeWidth - Math.max(0, insets.left) - Math.max(0, insets.right));
  const availableHeight = Math.max(0, safeHeight - Math.max(0, insets.top) - Math.max(0, insets.bottom));
  const navigation = options.navigationRail && availableWidth >= 700 && availableHeight >= 480 ? 'rail' : 'bar';
  const railWidth = navigation === 'rail' ? NAVIGATION_RAIL_WIDTH : 0;
  const contentWidth = Math.min(Math.max(0, availableWidth - railWidth), EXPANDED_CONTENT_MAX_WIDTH);
  const windowClass: WindowClass = contentWidth >= 840 ? 'expanded' : contentWidth >= 600 ? 'medium' : 'compact';
  return {
    windowClass,
    navigation,
    railWidth,
    contentWidth,
    availableHeight,
    fontScale,
    readingWidth: Math.min(contentWidth, READING_MAX_WIDTH),
    columns: contentWidth >= 760 && fontScale <= 1.35 ? 2 : 1,
    shortLandscape: safeWidth > safeHeight && availableHeight < 500,
  };
}

export function boundedWidth(available: number, maximum = COMPONENT_MAX_WIDTH): number {
  return Math.min(Math.max(0, available), maximum);
}

export function boundedSheetWidth(windowWidth: number, inset = 40): number {
  return Math.min(Math.max(0, windowWidth - Math.max(0, inset)), SHEET_MAX_WIDTH);
}

import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  adaptiveLayout,
  type AdaptiveLayout,
  type AdaptiveLayoutOptions,
} from '@/lib/adaptiveLayout';

/** Re-renders on every window/cutout/font-scale change; no screen-size caching. */
export function useAdaptiveLayout(options: AdaptiveLayoutOptions = {}): AdaptiveLayout {
  const { width, height, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const navigationRail = options.navigationRail ?? false;
  return useMemo(
    () => adaptiveLayout(width, height, insets, fontScale, { navigationRail }),
    [width, height, fontScale, insets.top, insets.right, insets.bottom, insets.left, navigationRail],
  );
}

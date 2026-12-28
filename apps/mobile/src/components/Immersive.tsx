/**
 * 全局沉浸式边缘层：内容延伸到状态栏与导航栏后方，再用柔和渐隐保持图标可读。
 * 页面首尾仍保留安全区内边距，滚动到端点时不会被系统栏或底栏挡住。
 */
import type { ReactNode } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { layout, radius } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { withAlpha } from '@/lib/color';
import { boundedWidth } from '@/lib/adaptiveLayout';
import { GlassSurface } from './glass';

/** 只托住系统图标，工具栏与天气背景一起滚动。 */
export function StatusBarVeil() {
  const { c } = useTheme();
  const { top } = useSafeAreaInsets();
  if (top <= 0) return null;
  return (
    <LinearGradient
      pointerEvents="none"
      colors={[withAlpha(c.canvas, 0.96), withAlpha(c.canvas, 0.90), withAlpha(c.canvas, 0)]}
      locations={[0, 0.68, 1]}
      style={[styles.topVeil, { height: top + 6 }]}
    />
  );
}

export function BottomSafeVeil() {
  const { c } = useTheme();
  const { bottom } = useSafeAreaInsets();
  return (
    <LinearGradient
      pointerEvents="none"
      colors={[withAlpha(c.canvas, 0), withAlpha(c.canvas, 0.88), c.canvas]}
      locations={[0, 0.46, 1]}
      style={[styles.bottomVeil, { height: bottom + layout.panelGap * 2 }]}
    />
  );
}

export function GlassActionBar({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const widthAvailable = width - insets.left - insets.right - layout.pageMarginHero * 2;
  const barWidth = boundedWidth(widthAvailable);
  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.actionHost,
        {
          paddingBottom: Math.max(insets.bottom, layout.tabBarInsetBottom),
          paddingLeft: layout.pageMarginHero + insets.left,
          paddingRight: layout.pageMarginHero + insets.right,
        },
      ]}
    >
      <GlassSurface
        tone="floating"
        allowBlur
        shapeRadius={radius.panel}
        style={styles.actionBar}
        containerStyle={{ width: barWidth }}
      >
        {children}
      </GlassSurface>
    </View>
  );
}

const styles = StyleSheet.create({
  topVeil: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 30,
  },
  bottomVeil: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 20,
  },
  actionHost: {
    alignItems: 'center',
    paddingTop: layout.panelGapTight,
  },
  actionBar: {
    paddingHorizontal: layout.panelPadX,
    paddingVertical: layout.panelPadY,
    gap: layout.panelGapTight,
  },
});

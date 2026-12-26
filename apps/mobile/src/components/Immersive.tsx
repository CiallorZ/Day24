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

/** 状态栏柔光：用 canvas 渐变托住系统图标与顶部工具栏，向下自然融进天气画布。 */
export function StatusBarVeil({ compact = false }: { compact?: boolean }) {
  const { c, isDark } = useTheme();
  const { top } = useSafeAreaInsets();
  // 与 FloatingToolbar 的顶部间距、胶囊高度保持一致，滚到工具栏后的正文才会柔和退场。
  const toolbarBottom = Math.max(0, top) + (compact ? 1 : 8 + layout.toolbarPillHeight);
  const fadeHeight = 20;
  const height = Math.max(1, toolbarBottom + fadeHeight);
  const insetStop = top > 0 ? Math.min(0.72, top / height) : 0.001;
  const toolbarStop = Math.min(0.94, toolbarBottom / height);
  return (
    <LinearGradient
      pointerEvents="none"
      colors={[
        withAlpha(c.canvas, isDark ? 1 : 0.99),
        c.canvas,
        withAlpha(c.canvas, isDark ? 0.99 : 0.97),
        withAlpha(c.canvas, 0),
      ]}
      locations={[0, insetStop, toolbarStop, 1]}
      style={[styles.topVeil, { height }]}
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

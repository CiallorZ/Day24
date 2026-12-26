import { useMotionPreference } from '@/lib/useMotionPreference';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Alert } from '@day24/contract';
import { layout, motion, radius } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { Icon } from '@/design/icons';
import { alertLevelText } from '@/lib/alertGuidance';
import { alertTone } from '@/lib/alertCenter';
import { withAlpha } from '@/lib/color';
import { T } from './primitives';
import { GlassSurface } from './glass';

export function AlertTipCard({
  alert,
  onOpen,
  onDismiss,
}: {
  alert: Alert;
  onOpen: () => void;
  onDismiss: () => void;
}) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const reduced = useMotionPreference();
  const [openHovered, setOpenHovered] = useState(false);
  const [openFocused, setOpenFocused] = useState(false);
  const [dismissHovered, setDismissHovered] = useState(false);
  const [dismissFocused, setDismissFocused] = useState(false);
  const progress = useSharedValue(reduced ? 1 : 0);
  const tone = alertTone(alert.level);
  const accent = tone === 'blue' ? c.alertBlue : tone === 'yellow' ? c.alertYellow : tone === 'orange' ? c.alertOrange : tone === 'red' ? c.alertRed : c.tint;

  useEffect(() => {
    progress.value = withTiming(1, { duration: reduced ? 0 : motion.duration.base, easing: Easing.out(Easing.cubic) });
  }, [progress, reduced]);
  const style = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * -10 }],
  }));

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[{ position: 'absolute', left: layout.pageMarginList, right: layout.pageMarginList, top: insets.top + 56, zIndex: 24 }, style]}
    >
      <GlassSurface tone="floating" material="regular" allowBlur tint={withAlpha(accent, 0.22)} shapeRadius={radius.panel} style={{ paddingHorizontal: 14, paddingVertical: 12 }}>
        <Pressable
          onPress={onOpen}
          accessibilityRole="button"
          accessibilityLabel={`${alert.title}，打开通知中心`}
          onHoverIn={() => setOpenHovered(true)}
          onHoverOut={() => setOpenHovered(false)}
          onFocus={() => setOpenFocused(true)}
          onBlur={() => setOpenFocused(false)}
          style={({ pressed }) => [
            { borderRadius: radius.panel, borderWidth: 2, borderColor: 'transparent' },
            (pressed || openHovered) && { backgroundColor: c.lgHighlight },
            openFocused && { borderColor: c.tint },
          ]}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ width: 8, height: 8, borderRadius: radius.circle, backgroundColor: accent }} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T role="caption" color={accent}>{alertLevelText(alert.level)}预警</T>
              <T role="panelTitle" numberOfLines={2} style={{ marginTop: 2 }}>{alert.title}</T>
            </View>
            <Pressable
              onPress={onDismiss}
              accessibilityRole="button"
              accessibilityLabel="关闭预警提示"
              hitSlop={8}
              onHoverIn={() => setDismissHovered(true)}
              onHoverOut={() => setDismissHovered(false)}
              onFocus={() => setDismissFocused(true)}
              onBlur={() => setDismissFocused(false)}
              style={({ pressed }) => [
                { width: 28, height: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(c.ink, 0.04), borderRadius: radius.circle, borderWidth: 2, borderColor: 'transparent' },
                (pressed || dismissHovered) && { backgroundColor: c.lgHighlight },
                dismissFocused && { borderColor: c.tint },
              ]}
            >
              <Icon name="close" size={14} color={c.ink2} />
            </Pressable>
          </View>
        </Pressable>
      </GlassSurface>
    </Animated.View>
  );
}

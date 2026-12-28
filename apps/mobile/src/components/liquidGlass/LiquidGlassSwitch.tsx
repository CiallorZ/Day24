import { useMotionPreference } from '@/lib/useMotionPreference';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { layout, motion, radius, stroke } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { finiteOr, lgSpring, pressScaleForSize } from '@/lib/liquidGlassMotion';
import { sliderProgressFromX, switchValueAfterDrag } from '@/lib/glassGesture';
import { withAlpha } from '@/lib/color';
import { useReduceTransparency } from '../glass';
import { chipShadow } from '@/design/elevation';

export function LiquidGlassSwitch({
  value,
  onValueChange,
  disabled = false,
  accessibilityLabel,
}: {
  value: boolean;
  onValueChange: (next: boolean) => void;
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  const { c, isDark } = useTheme();
  const reduced = useMotionPreference();
  const opaque = useReduceTransparency();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const progress = useSharedValue(value ? 1 : 0);
  const start = useSharedValue(value ? 1 : 0);
  const lift = useSharedValue(0);
  const travel = layout.lgSwitchWidth - layout.lgSwitchHeight;
  const growth = pressScaleForSize(layout.lgSwitchHeight) - 1;

  useEffect(() => {
    if (reduced || disabled) lift.value = 0;
    progress.value = reduced || disabled ? Number(value) : withSpring(Number(value), lgSpring('lensMove'));
  }, [disabled, lift, progress, reduced, value]);

  const thumbStyle = useAnimatedStyle(() => {
    const t = sliderProgressFromX(progress.value, 1);
    const held = reduced ? 0 : finiteOr(lift.value, 0);
    const stretch = reduced ? 0 : 4 * t * (1 - t) * growth;
    return {
      opacity: opaque ? 1 : 1 - Math.max(0, held) * 0.12,
      transform: [
        { translateX: t * travel },
        { scaleX: 1 + held * growth + stretch },
        { scaleY: 1 + held * growth - stretch * 0.5 },
      ],
    };
  });
  const fillStyle = useAnimatedStyle(() => ({
    opacity: sliderProgressFromX(progress.value, 1),
  }));

  const commit = (next: boolean) => {
    if (disabled || next === value) return;
    onValueChange(next);
  };
  const pan = Gesture.Pan()
    .enabled(!disabled)
    .activeOffsetX([-8, 8])
    .failOffsetY([-8, 8])
    .onBegin(() => {
      lift.value = reduced ? 0 : withSpring(1, lgSpring('held'));
      start.value = sliderProgressFromX(progress.value, 1);
    })
    .onUpdate((event) => {
      if (!reduced) progress.value = sliderProgressFromX(start.value * travel + event.translationX, travel);
    })
    .onEnd((event, success) => {
      if (success) runOnJS(commit)(switchValueAfterDrag(event.translationX, value));
    })
    .onFinalize(() => {
      lift.value = reduced ? 0 : withSpring(0, lgSpring('release'));
      // 权限申请或保存可能失败，松手和取消都以外部确认的值为准。
      progress.value = reduced ? Number(value) : withSpring(Number(value), lgSpring('lensMove'));
    });

  return (
    <GestureDetector gesture={pan}>
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ checked: value, disabled }}
        disabled={disabled}
        onPress={() => onValueChange(!value)}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[styles.hit, (hovered || focused) && { outlineWidth: 2, outlineColor: focused ? c.tint : c.lgAccent }, disabled && { opacity: motion.pressDisabledOpacity }]}
      >
        <View style={[styles.track, { backgroundColor: opaque ? c.hairline : c.lgSwitchOff }]}>
          <Animated.View style={[styles.fill, { backgroundColor: c.lgSwitchOn }, fillStyle]} />
          {!opaque && <LinearGradient pointerEvents="none" colors={[c.lgSeparator, c.lgInnerLift, c.lgPill]} style={StyleSheet.absoluteFill} />}
        </View>
        <Animated.View
          style={[
            styles.thumb,
            { backgroundColor: opaque ? c.markerRing : withAlpha(c.markerRing, 0.82), borderColor: c.lgSpecular, ...chipShadow(c.ink, isDark) },
            thumbStyle,
          ]}
        >
          {!opaque && <LinearGradient pointerEvents="none" colors={[c.markerRing, c.lgInnerLift, c.lgSpecular]}
            start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }} style={[StyleSheet.absoluteFill, { borderRadius: radius.circle }]} />}
        </Animated.View>
      </Pressable>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  hit: {
    width: layout.lgSwitchWidth,
    height: layout.lgSwitchHeight,
    justifyContent: 'center',
    borderRadius: radius.capsule,
  },
  track: {
    ...StyleSheet.absoluteFill,
    borderRadius: radius.capsule,
    overflow: 'hidden',
  },
  fill: {
    ...StyleSheet.absoluteFill,
  },
  thumb: {
    position: 'absolute',
    borderWidth: stroke.rim,
    left: 1,
    width: layout.lgSwitchHeight - 2,
    height: layout.lgSwitchHeight - 2,
    borderRadius: radius.circle,
  },
});

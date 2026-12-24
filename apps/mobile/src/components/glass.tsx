/**
 * 液态玻璃原语：浮空 chrome、功能按钮与弹层共用同一套材质语言。
 * 透明度与模糊按设备档位及系统「减少透明度」设置降级，内容面板仍不做实时模糊。
 */
import { useEffect, useState, type ComponentRef, type ReactNode, type RefObject } from 'react';
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type AccessibilityRole,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { motion, radius, stroke } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { glassShadow } from '@/design/elevation';
import { withAlpha } from '@/lib/color';
import { canBlurChrome, chromeBlurRadius } from '@/lib/deviceTier';

export type GlassTone = 'floating' | 'control' | 'sheet';

export function useReduceTransparency() {
  const [reduceTransparency, setReduceTransparency] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceTransparencyEnabled().then(setReduceTransparency);
    const subscription = AccessibilityInfo.addEventListener('reduceTransparencyChanged', setReduceTransparency);
    return () => subscription.remove();
  }, []);
  return reduceTransparency;
}

type GlassSurfaceProps = ViewProps & {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  shapeRadius?: number;
  blurTarget?: RefObject<ComponentRef<typeof View> | null>;
  allowBlur?: boolean;
  externalGlass?: boolean;
  tone?: GlassTone;
  highlight?: SharedValue<number>;
  frostedBackdrop?: boolean;
};

export function GlassSurface({
  children,
  style,
  containerStyle,
  shapeRadius = radius.capsule,
  blurTarget,
  allowBlur = false,
  externalGlass = false,
  tone = 'floating',
  highlight,
  frostedBackdrop = false,
  pointerEvents,
  ...rest
}: GlassSurfaceProps) {
  const { c, isDark } = useTheme();
  const reduceTransparency = useReduceTransparency();
  const tint = isDark ? c.well : c.markerRing;
  // Android 的透明 Modal 无法跨窗口实时采样，弹层改用更致密的磨砂基底，
  // 避免底层文字透出后与弹层内容重叠；iOS 仍由 BlurView / Liquid Glass 提供实时模糊。
  const sheetAlpha = Platform.OS === 'ios' || frostedBackdrop ? (isDark ? 0.78 : 0.80) : (isDark ? 0.96 : 0.97);
  const solidAlpha = tone === 'sheet' ? sheetAlpha : tone === 'control' ? (isDark ? 0.62 : 0.64) : (isDark ? 0.58 : 0.60);
  const blurAlpha = tone === 'sheet' ? (isDark ? 0.56 : 0.52) : tone === 'control' ? (isDark ? 0.46 : 0.44) : (isDark ? 0.42 : 0.40);
  const iosNativeGlass = !reduceTransparency && !externalGlass && allowBlur && Platform.OS === 'ios' && isLiquidGlassAvailable() && isGlassEffectAPIAvailable();
  const nativeBlur = !reduceTransparency && !externalGlass && !iosNativeGlass && allowBlur && (
    Platform.OS === 'ios' ||
    (Platform.OS === 'android' && Number(Platform.Version) >= 31 && canBlurChrome() && Boolean(blurTarget?.current))
  );
  const innerBase = [
    styles.clip,
    {
      borderRadius: shapeRadius,
      borderColor: isDark ? c.rimLow : withAlpha(c.ink, 0.12),
      borderTopColor: c.rim,
      borderBottomColor: isDark ? c.rimLow : withAlpha(c.ink, 0.18),
    },
    style,
  ];
  const hasLiveMaterial = iosNativeGlass || nativeBlur;
  const outerBase = [
    styles.shadowWrap,
    {
      borderRadius: shapeRadius,
      backgroundColor: reduceTransparency || externalGlass || hasLiveMaterial ? undefined : withAlpha(tint, solidAlpha),
      ...glassShadow(c.ink, isDark),
    },
    containerStyle,
  ];
  const sheen = (
    <LinearGradient
      pointerEvents="none"
      colors={[
        withAlpha(c.markerRing, isDark ? 0.15 : 0.52),
        withAlpha(c.markerRing, isDark ? 0.025 : 0.08),
        withAlpha(c.ink, isDark ? 0.14 : 0.025),
      ]}
      locations={[0, 0.46, 1]}
      start={{ x: 0, y: 0 }}
      end={{ x: 0, y: 1 }}
      style={StyleSheet.absoluteFill}
    />
  );
  const highlightStyle = useAnimatedStyle(() => ({ opacity: highlight ? highlight.value * (isDark ? 0.34 : 0.56) : 0 }));
  const highlightLayer = highlight ? (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(c.markerRing, isDark ? 0.20 : 0.48) }, highlightStyle]}
    />
  ) : null;

  if (reduceTransparency) {
    return (
      <View pointerEvents={pointerEvents} style={outerBase} {...rest}>
        <View pointerEvents={pointerEvents} style={[innerBase, { backgroundColor: isDark ? c.well : c.markerRing }]}>{children}</View>
      </View>
    );
  }

  if (iosNativeGlass) {
    return (
      <View pointerEvents={pointerEvents} style={outerBase} {...rest}>
        <GlassView glassEffectStyle="regular" colorScheme={isDark ? 'dark' : 'light'} style={[innerBase, { backgroundColor: 'transparent' }]}>
          {sheen}
          {highlightLayer}
          {children}
        </GlassView>
      </View>
    );
  }

  return (
    <View pointerEvents={pointerEvents} style={outerBase} {...rest}>
      <View pointerEvents={pointerEvents} style={[innerBase, { backgroundColor: externalGlass ? 'transparent' : undefined }]}>
        {nativeBlur ? (
          <>
            <BlurView
              pointerEvents="none"
              blurTarget={blurTarget}
              blurMethod={Platform.OS === 'android' ? 'dimezisBlurViewSdk31Plus' : undefined}
              intensity={chromeBlurRadius()}
              blurReductionFactor={2}
              tint={isDark ? 'dark' : 'light'}
              style={StyleSheet.absoluteFill}
            />
            {!externalGlass ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(tint, blurAlpha) }]} /> : null}
          </>
        ) : null}
        {sheen}
        {highlightLayer}
        {children}
      </View>
    </View>
  );
}

type GlassPressableProps = {
  children: ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  shapeRadius?: number;
  blurTarget?: RefObject<ComponentRef<typeof View> | null>;
  allowBlur?: boolean;
  tone?: GlassTone;
  selected?: boolean;
  accessibilityRole?: AccessibilityRole;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  accessibilityState?: ViewProps['accessibilityState'];
  hitSlop?: ViewProps['hitSlop'];
  testID?: string;
};

export function GlassPressable({
  children,
  onPress,
  disabled = false,
  style,
  containerStyle,
  shapeRadius = radius.capsule,
  blurTarget,
  allowBlur = false,
  tone = 'control',
  selected,
  accessibilityRole = 'button',
  accessibilityLabel,
  accessibilityHint,
  accessibilityState,
  hitSlop,
  testID,
}: GlassPressableProps) {
  const press = useSharedValue(0);
  const reduced = useReducedMotion();
  const pressIn = () => {
    press.value = withTiming(1, {
      duration: reduced ? 0 : motion.duration.instant,
      easing: Easing.out(Easing.cubic),
    });
  };
  const pressOut = () => {
    press.value = reduced
      ? withTiming(0, { duration: 0 })
      : withSpring(0, { duration: motion.duration.fast, dampingRatio: motion.tabPillDampingRatio });
  };
  const motionStyle = useAnimatedStyle(() => {
    const p = reduced ? 0 : press.value;
    return { transform: [{ scale: 1 - (1 - motion.pressScale) * p }] };
  });

  return (
    <Pressable
      onPress={onPress}
      onPressIn={pressIn}
      onPressOut={pressOut}
      disabled={disabled}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ ...accessibilityState, disabled: disabled || accessibilityState?.disabled, selected: selected ?? accessibilityState?.selected }}
      hitSlop={hitSlop}
      testID={testID}
      style={[styles.pressLayout, containerStyle, disabled && { opacity: 0.55 }]}
    >
      <Animated.View style={[styles.pressInner, motionStyle]}>
        <GlassSurface
          tone={tone}
          allowBlur={allowBlur}
          blurTarget={blurTarget}
          shapeRadius={shapeRadius}
          highlight={press}
          style={style}
        >
          {children}
        </GlassSurface>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  shadowWrap: {
    position: 'relative',
  },
  clip: {
    overflow: 'hidden',
    borderWidth: stroke.rim,
  },
  pressLayout: {
    position: 'relative',
  },
  pressInner: {
    position: 'relative',
  },
});

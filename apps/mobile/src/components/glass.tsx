/**
 * Liquid Glass 原语：regular / clear 两种材质，浮空 chrome 可叠加实时模糊。
 * 内容面板只合成光学层，不做实时模糊。
 */
import { useEffect, useState, type ComponentRef, type ReactNode, type RefObject } from 'react';
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type AccessibilityRole,
  type GestureResponderEvent,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { layout, motion, radius, stroke } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { glassShadow } from '@/design/elevation';
import { withAlpha } from '@/lib/color';
import { canBlurChrome, chromeBlurRadius } from '@/lib/deviceTier';
import { leanTowardFinger, lgSpring, pressScaleForSize } from '@/lib/liquidGlassMotion';
import { LiquidGlassOptics, type LiquidGlassMaterial } from './liquidGlass/LiquidGlassOptics';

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
  material?: LiquidGlassMaterial;
  tint?: string;
  highlight?: SharedValue<number>;
  frostedBackdrop?: boolean;
  glow?: SharedValue<number>;
  touchX?: SharedValue<number>;
  touchY?: SharedValue<number>;
};

function materialForTone(tone: GlassTone, material?: LiquidGlassMaterial): LiquidGlassMaterial {
  if (material) return material;
  return tone === 'sheet' ? 'regular' : tone === 'control' ? 'clear' : 'regular';
}

export function GlassSurface({
  children,
  style,
  containerStyle,
  shapeRadius = radius.capsule,
  blurTarget,
  allowBlur = false,
  externalGlass = false,
  tone = 'floating',
  material,
  tint,
  highlight,
  frostedBackdrop = false,
  glow,
  touchX,
  touchY,
  pointerEvents,
  ...rest
}: GlassSurfaceProps) {
  const { c, isDark } = useTheme();
  const reduceTransparency = useReduceTransparency();
  const resolved = materialForTone(tone, material);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [glowState, setGlowState] = useState({ glow: 0, x: 0, y: 0 });
  const fill = resolved === 'clear' ? c.lgClear : c.lgRegular;
  const sheetAlpha = Platform.OS === 'ios' || frostedBackdrop ? (isDark ? 0.78 : 0.80) : (isDark ? 0.92 : 0.94);
  const iosNativeGlass = !reduceTransparency && !externalGlass && allowBlur && Platform.OS === 'ios' && isLiquidGlassAvailable() && isGlassEffectAPIAvailable();
  const nativeBlur = !reduceTransparency && !externalGlass && !iosNativeGlass && allowBlur && (
    Platform.OS === 'ios' ||
    (Platform.OS === 'android' && Number(Platform.Version) >= 31 && canBlurChrome() && Boolean(blurTarget?.current))
  );
  const innerBase = [
    styles.clip,
    {
      borderRadius: shapeRadius,
      borderColor: isDark ? c.rimLow : withAlpha(c.ink, 0.08),
      borderTopColor: c.lgSpecular,
      borderBottomColor: isDark ? c.rimLow : withAlpha(c.ink, 0.10),
    },
    style,
  ];
  const hasLiveMaterial = iosNativeGlass || nativeBlur;
  const outerBase = [
    styles.shadowWrap,
    {
      borderRadius: shapeRadius,
      backgroundColor: reduceTransparency ? (isDark ? c.well : c.markerRing) : undefined,
      ...glassShadow(c.ink, isDark),
    },
    containerStyle,
  ];
  const highlightStyle = useAnimatedStyle(() => ({ opacity: highlight ? highlight.value * (isDark ? 0.28 : 0.42) : 0 }));
  const highlightLayer = highlight ? (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(c.markerRing, isDark ? 0.18 : 0.36) }, highlightStyle]}
    />
  ) : null;

  useEffect(() => {
    if (!glow) return;
    const id = setInterval(() => {
      setGlowState({
        glow: glow.value,
        x: touchX?.value ?? size.width * 0.5,
        y: touchY?.value ?? size.height * 0.5,
      });
    }, 32);
    return () => clearInterval(id);
  }, [glow, size.height, size.width, touchX, touchY]);

  const optics = !reduceTransparency ? (
    <LiquidGlassOptics
      width={size.width}
      height={size.height}
      radius={shapeRadius}
      material={resolved}
      tint={tint}
      glow={glow ? glowState.glow : 0}
      touchX={glowState.x}
      touchY={glowState.y}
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
        <GlassView
          glassEffectStyle={resolved === 'clear' ? 'clear' : 'regular'}
          colorScheme={isDark ? 'dark' : 'light'}
          tintColor={tint}
          style={[innerBase, { backgroundColor: 'transparent' }]}
          onLayout={(event) => setSize(event.nativeEvent.layout)}
        >
          {optics}
          {highlightLayer}
          {children}
        </GlassView>
      </View>
    );
  }

  return (
    <View pointerEvents={pointerEvents} style={outerBase} {...rest}>
      <View
        pointerEvents={pointerEvents}
        style={[innerBase, { backgroundColor: externalGlass ? 'transparent' : (tone === 'sheet' ? withAlpha(isDark ? c.well : c.markerRing, sheetAlpha) : fill) }]}
        onLayout={(event) => setSize(event.nativeEvent.layout)}
      >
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
            {!externalGlass ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(isDark ? c.well : c.markerRing, resolved === 'clear' ? 0.22 : 0.40) }]} /> : null}
          </>
        ) : null}
        {optics}
        {tint ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: tint }]} /> : null}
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
  material?: LiquidGlassMaterial;
  tint?: string;
  selected?: boolean;
  large?: boolean;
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
  material,
  tint,
  selected,
  large = false,
  accessibilityRole = 'button',
  accessibilityLabel,
  accessibilityHint,
  accessibilityState,
  hitSlop,
  testID,
}: GlassPressableProps) {
  const press = useSharedValue(0);
  const glow = useSharedValue(0);
  const leanX = useSharedValue(0);
  const leanY = useSharedValue(0);
  const touchX = useSharedValue(0);
  const touchY = useSharedValue(0);
  const reduced = useReducedMotion();
  const [side, setSide] = useState<number>(layout.lgButtonHeight);
  const grow = pressScaleForSize(side);

  const pressIn = (event: GestureResponderEvent) => {
    touchX.value = event.nativeEvent.locationX;
    touchY.value = event.nativeEvent.locationY;
    press.value = reduced ? 1 : withSpring(1, lgSpring(large ? 'heldLarge' : 'held'));
    glow.value = reduced ? 0 : withSpring(1, lgSpring('glowIn'));
  };
  const pressOut = () => {
    press.value = reduced ? 0 : withSpring(0, lgSpring(large ? 'releaseLarge' : 'release'));
    glow.value = reduced ? 0 : withSpring(0, lgSpring('glowOut'));
    leanX.value = reduced ? 0 : withSpring(0, lgSpring('release'));
    leanY.value = reduced ? 0 : withSpring(0, lgSpring('release'));
  };
  const motionStyle = useAnimatedStyle(() => {
    const p = reduced ? 0 : press.value;
    return {
      transform: [
        { translateX: leanX.value },
        { translateY: leanY.value },
        { scale: 1 + (grow - 1) * p },
      ],
    };
  });
  const labelStyle = useAnimatedStyle(() => ({
    opacity: reduced ? 1 : 1 - press.value * (1 - motion.pressOpacity),
  }));

  return (
    <Pressable
      onPress={onPress}
      onPressIn={pressIn}
      onPressOut={pressOut}
      onTouchMove={(event) => {
        if (reduced) return;
        leanX.value = leanTowardFinger(event.nativeEvent.locationX - touchX.value);
        leanY.value = leanTowardFinger(event.nativeEvent.locationY - touchY.value);
        touchX.value = event.nativeEvent.locationX;
        touchY.value = event.nativeEvent.locationY;
      }}
      disabled={disabled}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ ...accessibilityState, disabled: disabled || accessibilityState?.disabled, selected: selected ?? accessibilityState?.selected }}
      hitSlop={hitSlop}
      testID={testID}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setSide(Math.min(width, height) || layout.lgButtonHeight);
      }}
      style={[styles.pressLayout, containerStyle, disabled && { opacity: motion.pressDisabledOpacity }]}
    >
      <Animated.View style={[styles.pressInner, motionStyle]}>
        <GlassSurface
          tone={tone}
          material={material}
          tint={tint}
          allowBlur={allowBlur}
          blurTarget={blurTarget}
          shapeRadius={shapeRadius}
          highlight={press}
          glow={glow}
          touchX={touchX}
          touchY={touchY}
        >
          <Animated.View style={[style, labelStyle]}>{children}</Animated.View>
        </GlassSurface>
      </Animated.View>
    </Pressable>
  );
}

export function LiquidGlassSurface(props: GlassSurfaceProps) {
  return <GlassSurface {...props} />;
}

export function LiquidGlassButton(props: GlassPressableProps) {
  return <GlassPressable {...props} />;
}

export function LiquidGlassIconButton(props: GlassPressableProps) {
  return <GlassPressable shapeRadius={radius.circle} {...props} />;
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

/**
 * Liquid Glass 原语：regular / clear 两种材质，浮空 chrome 可叠加实时模糊。
 * 内容面板只合成光学层，不做实时模糊。内部保持超薄面纱，避免乳白叠层把页面洗成不通透。
 */
import { useMotionPreference } from '@/lib/useMotionPreference';
import { useRef, useState, useSyncExternalStore, type ComponentRef, type ReactNode, type RefObject } from 'react';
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
import { LinearGradient } from 'expo-linear-gradient';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import { layout, motion, radius, stroke } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { glassShadow } from '@/design/elevation';
import { withAlpha } from '@/lib/color';
import { canBlurChrome, chromeBlurRadius, deviceTier } from '@/lib/deviceTier';
import { finiteOr, glassPressScale, leanTowardFinger, lgSpring, positiveSize } from '@/lib/liquidGlassMotion';
import { LiquidGlassOptics, type LiquidGlassMaterial } from './liquidGlass/LiquidGlassOptics';

export type GlassTone = 'floating' | 'control' | 'sheet';

// 同屏玻璃面共享系统监听，避免每个按钮、面板单独跨桥查询。
const listeners = new Set<() => void>();
let transparencyReduced = false;
let subscription: { remove(): void } | undefined;
function subscribeTransparency(listener: () => void) {
  listeners.add(listener);
  if (!subscription) {
    let changed = false;
    const update = (value: boolean) => {
      changed = true;
      transparencyReduced = value;
      listeners.forEach(notify => notify());
    };
    const active = AccessibilityInfo.addEventListener('reduceTransparencyChanged', update);
    subscription = active;
    void AccessibilityInfo.isReduceTransparencyEnabled().then(value => {
      if (!changed && subscription === active) update(value);
    }).catch(error => console.warn('读取减少透明度设置失败，保留当前玻璃状态', error));
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      subscription?.remove();
      subscription = undefined;
    }
  };
}
const readTransparency = () => transparencyReduced;

export function useReduceTransparency() {
  return useSyncExternalStore(subscribeTransparency, readTransparency, readTransparency);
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
  surfaceColor?: string;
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
  surfaceColor,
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
  const low = deviceTier() === 'low';
  const composite = low && (tone !== 'sheet' || allowBlur);
  const fill = low && allowBlur ? withAlpha(isDark ? c.well : c.markerRing, isDark ? 0.79 : 0.66) : resolved === 'clear' ? c.lgClear : c.lgRegular;
  // 已有跨窗口磨砂背景时只绘制本层边缘，不重复模糊。
  const canBlur = allowBlur && !frostedBackdrop && !reduceTransparency && !externalGlass && canBlurChrome();
  const iosNativeGlass = canBlur && Platform.OS === 'ios' && isLiquidGlassAvailable() && isGlassEffectAPIAvailable();
  const nativeBlur = canBlur && !iosNativeGlass && (
    Platform.OS === 'ios' ||
    (Platform.OS === 'android' && Number(Platform.Version) >= 31 && Boolean(blurTarget?.current))
  );
  const useOptics = !reduceTransparency && !low && !iosNativeGlass && !externalGlass;
  const innerBase = [
    styles.clip,
    {
      borderRadius: shapeRadius,
      borderColor: isDark ? c.rimLow : withAlpha(c.ink, 0.06),
      ...(composite && !reduceTransparency ? { borderWidth: 1, borderLeftColor: c.lgSpecular, borderRightColor: c.rimLow } : {}),
      borderTopColor: useOptics || (isDark && !allowBlur) ? c.rimLow : c.lgSpecular,
      borderBottomColor: isDark ? c.rimLow : withAlpha(c.ink, 0.08),
    },
    style,
  ];
  const outerBase = [
    styles.shadowWrap,
    {
      borderRadius: shapeRadius,
      backgroundColor: reduceTransparency ? isDark ? c.well : c.markerRing : undefined,
      ...(Platform.OS === 'android' ? {} : glassShadow(c.ink, isDark)),
    },
    containerStyle,
  ];
  const highlightStyle = useAnimatedStyle(() => ({ opacity: highlight ? highlight.value * (isDark ? 0.22 : 0.28) : 0 }));
  // 原生 Dock 已绘制折射、边缘和底色，内容容器只负责布局。
  if (externalGlass) {
    return <View pointerEvents={pointerEvents} style={[containerStyle, style]} {...rest}>{children}</View>;
  }
  // Android 在已有圆角容器上切换 boxShadow 时会留下矩形底边。
  // 仅挂载浅色阴影，保持内容、焦点和滚动位置不变。
  const androidShadow = Platform.OS === 'android' && !isDark ? (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: shapeRadius }, glassShadow(c.ink)]} />
  ) : null;
  const highlightLayer = highlight ? (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(c.lgAccent, isDark ? 0.16 : 0.18) }, highlightStyle]}
    />
  ) : null;

  const optics = useOptics ? (
    <LiquidGlassOptics
      width={size.width}
      height={size.height}
      radius={shapeRadius}
      material={resolved}
      glow={glow}
      touchX={touchX}
      touchY={touchY}
      sheet={tone === 'sheet' && !frostedBackdrop}
    />
  ) : null;

  const captureSize = (width: number, height: number) => {
    setSize(prev => prev.width === width && prev.height === height ? prev : {
      width: finiteOr(width, 0), height: finiteOr(height, 0),
    });
  };

  if (reduceTransparency) {
    return (
      <View pointerEvents={pointerEvents} style={outerBase} {...rest}>
        {androidShadow}
        <View pointerEvents={pointerEvents} style={[innerBase, { backgroundColor: isDark ? c.well : c.markerRing }]}>{children}</View>
      </View>
    );
  }

  if (iosNativeGlass) {
    return (
      <View pointerEvents={pointerEvents} style={outerBase} {...rest}>
        <GlassView
          glassEffectStyle={resolved === 'clear' ? 'clear' : 'regular'}
          isInteractive={Boolean(glow)}
          colorScheme={isDark ? 'dark' : 'light'}
          tintColor={tint}
          style={[innerBase, { borderWidth: 0, backgroundColor: surfaceColor ?? 'transparent' }]}
        >
          {highlightLayer}
          {children}
        </GlassView>
      </View>
    );
  }

  return (
    <View pointerEvents={pointerEvents} style={outerBase} {...rest}>
      {androidShadow}
      <View
        pointerEvents={pointerEvents}
        style={[innerBase, { backgroundColor: surfaceColor ?? fill }]}
        onLayout={useOptics ? (event) => captureSize(event.nativeEvent.layout.width, event.nativeEvent.layout.height) : undefined}
      >
        {nativeBlur ? (
          <BlurView
            pointerEvents="none"
            blurTarget={blurTarget}
            blurMethod={Platform.OS === 'android' ? 'dimezisBlurViewSdk31Plus' : undefined}
            intensity={chromeBlurRadius()}
            blurReductionFactor={2}
            tint={isDark ? 'dark' : 'light'}
            style={StyleSheet.absoluteFill}
          />
        ) : null}
        {composite && <LinearGradient
          pointerEvents="none" style={StyleSheet.absoluteFill}
          start={{ x: 0.24, y: 0 }} end={{ x: 0.48, y: 1 }}
          colors={[withAlpha(c.markerRing, isDark ? 0.19 : 0.72), withAlpha(c.markerRing, isDark ? 0.04 : 0.12),
            withAlpha(c.alertBlue, isDark ? 0.07 : 0.06), withAlpha(c.markerRing, isDark ? 0.1 : 0.37)]}
          locations={[0, 0.28, 0.78, 1]}
        />}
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
  const reduced = useMotionPreference();
  const { c } = useTheme();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const initialSize: { width: number; height: number } = { width: layout.lgButtonHeight, height: layout.lgButtonHeight };
  const size = useSharedValue(initialSize);
  const start = useRef({ active: false, x: 0, y: 0, ...initialSize });
  const dynamicLight = deviceTier() !== 'low' && !reduced && !disabled;

  const pressIn = (event: GestureResponderEvent) => {
    const origin = start.current;
    origin.active = true;
    origin.x = finiteOr(event.nativeEvent.locationX, origin.width / 2);
    origin.y = finiteOr(event.nativeEvent.locationY, origin.height / 2);
    if (dynamicLight) {
      touchX.value = origin.x;
      touchY.value = origin.y;
      glow.value = withSpring(1, lgSpring('glowIn'));
    }
    press.value = reduced ? 1 : withSpring(1, lgSpring(large ? 'heldLarge' : 'held'));
  };
  const pressOut = () => {
    start.current.active = false;
    press.value = reduced ? 0 : withSpring(0, lgSpring(large ? 'releaseLarge' : 'release'));
    glow.value = dynamicLight ? withSpring(0, lgSpring('glowOut')) : 0;
    leanX.value = reduced ? 0 : withSpring(0, lgSpring('release'));
    leanY.value = reduced ? 0 : withSpring(0, lgSpring('release'));
  };
  const motionStyle = useAnimatedStyle(() => {
    const p = reduced ? 0 : finiteOr(press.value, 0);
    const x = reduced ? 0 : finiteOr(leanX.value, 0);
    const y = reduced ? 0 : finiteOr(leanY.value, 0);
    const { scaleX, scaleY } = glassPressScale(size.value.width, size.value.height, p, x, y);
    return {
      transform: [
        { translateX: x }, { translateY: y }, { scaleX }, { scaleY },
      ],
    };
  });
  const labelStyle = useAnimatedStyle(() => ({
    opacity: reduced ? 1 : 1 - finiteOr(press.value, 0) * (1 - motion.pressOpacity),
  }));

  return (
    <Pressable
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onPressIn={pressIn}
      onPressOut={pressOut}
      onTouchMove={(event) => {
        if (reduced || disabled || !start.current.active) return;
        const { x, y, width, height } = start.current;
        const length = Math.max(width, height);
        leanX.value = leanTowardFinger(event.nativeEvent.locationX - x, length, x, width);
        leanY.value = leanTowardFinger(event.nativeEvent.locationY - y, length, y, height);
        if (dynamicLight) {
          touchX.value = finiteOr(event.nativeEvent.locationX, x);
          touchY.value = finiteOr(event.nativeEvent.locationY, y);
        }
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
        start.current.width = positiveSize(width, layout.lgButtonHeight);
        start.current.height = positiveSize(height, layout.lgButtonHeight);
        size.value = { width: start.current.width, height: start.current.height };
      }}
      style={[styles.pressLayout, containerStyle, disabled && { opacity: motion.pressDisabledOpacity }]}
    >
      <Animated.View style={[styles.pressInner, motionStyle]}>
        <GlassSurface
          tone={tone}
          material={material}
          tint={tint ?? (hovered ? c.lgHighlight : undefined)}
          allowBlur={allowBlur}
          blurTarget={blurTarget}
          shapeRadius={shapeRadius}
          highlight={press}
          glow={dynamicLight ? glow : undefined}
          touchX={touchX}
          touchY={touchY}
        >
          <Animated.View style={[style, labelStyle]}>{children}</Animated.View>
        </GlassSurface>
        {focused ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderWidth: 2, borderColor: c.tint, borderRadius: shapeRadius }]} /> : null}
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

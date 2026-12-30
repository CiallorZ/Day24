/**
 * 浮空 chrome：工具条胶囊/圆、胶囊标签栏、居中弹层。
 * 这三处是**唯一允许真模糊**的地方（docs/06 §2.2），并且按设备档位收敛半径。
 */
import { useMotionPreference } from '@/lib/useMotionPreference';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject, type ComponentRef } from 'react';
import { AccessibilityInfo, findNodeHandle, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type ViewProps } from 'react-native';
import { requireNativeView } from 'expo';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, Easing, Extrapolation, interpolate, interpolateColor, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnUI } from 'react-native-worklets';
import { layout, motion, radius, stroke, sys } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { font } from '@/design/typography';
import { Icon, type IconName } from '@/design/icons';
import { boundedSheetWidth, COMPONENT_MAX_WIDTH } from '@/lib/adaptiveLayout';
import { withAlpha } from '@/lib/color';
import { canBlurChrome, chromeBlurRadius } from '@/lib/deviceTier';
import { select } from '@/lib/haptics';
import { tabIndexAfterGesture, tabPositionDuringGesture, tabVelocityForSpring } from '@/lib/tabMotion';
import { useDockStyle } from '@/lib/useTodayDockScroll';
import { finiteOr, glassPressScale, lgSpring, positiveSize, tabLens } from '@/lib/liquidGlassMotion';
import { clampIndex, sheetDragOffset, sheetShouldClose } from '@/lib/glassGesture';
import { GlassPressable, GlassSurface, useReduceTransparency } from './glass';
import { useSceneCaptureTarget } from './SceneCapture';
import { GlassBackdrop, supportsNativeBackdrop } from './GlassBackdrop';

/* ---------------- 玻璃底：chrome 专用 ---------------- */

type GlassDockProps = ViewProps & { targetTag: number; panelWidth: number; blurRadius: number; dark: boolean; tintColor: string };
const NativeGlassDock = Platform.OS === 'android' && Number(Platform.Version) >= 33 && canBlurChrome()
  ? requireNativeView<GlassDockProps>('Day24Glass') : null;

/* ---------------- 工具条 ---------------- */

function BellMotion({ event, children }: { event?: string; children: ReactNode }) {
  const reduced = useMotionPreference();
  const angle = useSharedValue(0);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${angle.value}deg` }] }));
  useEffect(() => {
    angle.value = 0;
    if (event && !reduced) {
      angle.value = withSequence(...[14, -12, 9, -6, 3, 0].map(value => withTiming(value, { duration: 85 })));
    }
    return () => cancelAnimation(angle);
  }, [angle, event, reduced]);
  return <Animated.View style={style}>{children}</Animated.View>;
}

export function Toolbar({
  city,
  onCityPress,
  back,
  actions,
}: {
  city?: string;
  onCityPress?: () => void;
  back?: () => void;
  actions: Array<{ icon: IconName; onPress: () => void; label: string; color?: string; badge?: boolean; badgeColor?: string; shakeKey?: string; tint?: string }>;
}) {
  const { c } = useTheme();
  return (
    <View style={styles.toolbar}>
      {back ? (
        <GlassPressable
          onPress={back}
          accessibilityLabel="返回"
          accessibilityRole="button"
          material="regular"
          allowBlur
          style={styles.circle}
        >
          <Icon name="back" size={layout.toolbarGlyph} color={c.lgLabel} />
        </GlassPressable>
      ) : (
        <GlassPressable
          onPress={onCityPress}
          accessibilityRole="button"
          accessibilityLabel={`当前城市 ${city ?? ''}，点按切换`}
          material="regular"
          allowBlur
          containerStyle={styles.cityWrap}
          style={styles.pill}
        >
          <Icon name="pin" size={20} color={c.tint} />
          <Text style={[font('panelTitle'), { color: c.lgLabel, marginLeft: layout.lgButtonGap + 2, flexShrink: 1 }]} numberOfLines={1}>
            {city ?? '当前位置'}
          </Text>
        </GlassPressable>
      )}

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 0 }}>
        {actions.map((a) => (
          <GlassPressable
            key={a.label}
            onPress={a.onPress}
            accessibilityLabel={a.label}
            accessibilityRole="button"
            material="regular"
            allowBlur
            tint={a.tint}
            style={styles.circle}
          >
            {a.shakeKey ? (
              <BellMotion event={a.shakeKey}>
                <Icon name={a.icon} size={layout.toolbarGlyph} color={a.color ?? c.lgLabel} />
              </BellMotion>
            ) : <Icon name={a.icon} size={layout.toolbarGlyph} color={a.color ?? c.lgLabel} />}
            {a.badge ? <View style={{ position: 'absolute', top: 7, right: 7, width: 10, height: 10, borderWidth: stroke.rim, borderColor: c.canvas, borderRadius: radius.circle, backgroundColor: a.badgeColor ?? c.tint }} /> : null}
          </GlassPressable>
        ))}
      </View>
    </View>
  );
}

/** 下拉刷新指示器和通知弹层的初始安全偏移。 */
export const toolbarContentTop = (topInset: number) => Math.max(0, topInset) + 8 + layout.toolbarPillHeight;

/* ---------------- 标签栏 ---------------- */

export type TabKey = 'today' | 'hourly' | 'week';

const TABS: Array<{ key: TabKey; label: string; icon: IconName }> = [
  { key: 'today', label: '今日', icon: 'sun' },
  { key: 'hourly', label: '逐时', icon: 'chart' },
  { key: 'week', label: '预报', icon: 'calendar' },
];

function TabButton({ item, itemIndex, position, selected, onPress, reducedMotion }: {
  item: (typeof TABS)[number];
  itemIndex: number;
  position: SharedValue<number>;
  selected: boolean;
  onPress: () => void;
  reducedMotion: boolean;
}) {
  const { c } = useTheme();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const pressed = useSharedValue(0);
  const animatedStyle = useAnimatedStyle(() => {
    const pos = finiteOr(position.value, itemIndex);
    return {
      transform: [
        { translateY: reducedMotion ? 0 : interpolate(pos, [itemIndex - 1, itemIndex, itemIndex + 1], [1, 0, 1], Extrapolation.CLAMP) },
        { scale: reducedMotion ? 1 : interpolate(pos, [itemIndex - 1, itemIndex, itemIndex + 1], [0.94, 1, 0.94], Extrapolation.CLAMP) * interpolate(finiteOr(pressed.value, 0), [0, 1], [1, motion.pressScale], Extrapolation.CLAMP) },
      ],
    };
  });
  const labelStyle = useAnimatedStyle(() => ({
    color: interpolateColor(finiteOr(position.value, itemIndex), [itemIndex - 1, itemIndex, itemIndex + 1], [c.ink2, c.lgAccent, c.ink2]),
  }));
  const iconStyle = useAnimatedStyle(() => ({
    opacity: interpolate(finiteOr(position.value, itemIndex), [itemIndex - 1, itemIndex, itemIndex + 1], [1, 0, 1], Extrapolation.CLAMP),
  }));
  const selectedIconStyle = useAnimatedStyle(() => ({
    opacity: interpolate(finiteOr(position.value, itemIndex), [itemIndex - 1, itemIndex, itemIndex + 1], [0, 1, 0], Extrapolation.CLAMP),
  }));
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={`${item.label}${selected ? '，已选中' : ''}`}
      accessibilityState={{ selected }}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onPressIn={() => { pressed.value = withTiming(1, { duration: reducedMotion ? 0 : motion.duration.instant, easing: Easing.out(Easing.cubic) }); }}
      onPressOut={() => {
        pressed.value = reducedMotion
          ? withTiming(0, { duration: 0 })
          : withSpring(0, { duration: motion.duration.fast, dampingRatio: motion.tabPillDampingRatio });
      }}
      style={({ pressed: isPressed }) => [
        styles.tabItem,
        (isPressed || hovered) ? { backgroundColor: c.lgHighlight, borderRadius: radius.capsule } : null,
        focused ? { borderWidth: 2, borderColor: c.tint, borderRadius: radius.capsule } : null,
      ]}
    >
      <Animated.View style={[styles.tabContent, animatedStyle]}>
        <View style={styles.tabIcon}>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.tabIconLayer, iconStyle]}><Icon name={item.icon} size={layout.tabGlyph} color={c.ink2} /></Animated.View>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.tabIconLayer, selectedIconStyle]}><Icon name={item.icon} size={layout.tabGlyph} color={c.lgAccent} /></Animated.View>
        </View>
        <Animated.Text style={[font(selected ? 'tabLabelSelected' : 'tabLabel'), { marginTop: 1, lineHeight: 12 }, labelStyle]}>{item.label}</Animated.Text>
      </Animated.View>
    </Pressable>
  );
}

export function TabBar({
  hidden,
  value,
  onChange,
  onSearch,
  blurTarget,
}: {
  hidden: SharedValue<boolean>;
  value: TabKey;
  onChange: (k: TabKey) => void;
  onSearch?: () => void;
  blurTarget?: RefObject<ComponentRef<typeof View> | null> & { tag: number | null };
}) {
  const { c, isDark } = useTheme();
  const { width } = useWindowDimensions();
  const { bottom, left, right } = useSafeAreaInsets();
  const idealTab = layout.lgTabBarHeight * 1.5 + 1;
  const maxBar = width - left - right - layout.tabBarInsetX * 2 - (onSearch ? layout.tabDetachedCircle + 10 : 0);
  const barWidth = Math.min(idealTab * TABS.length + 8, Math.max(0, maxBar));
  const tabWidth = positiveSize((barWidth - 8) / TABS.length, 1);
  const index = Math.max(0, TABS.findIndex((t) => t.key === value));
  const x = useSharedValue(index);
  const lift = useSharedValue(0);
  const speed = useSharedValue(0);
  const dragStart = useSharedValue(index);
  const settledIndex = useSharedValue(index);
  const [searchHovered, setSearchHovered] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const searchPressed = useSharedValue(0);
  const reducedMotion = useMotionPreference();
  const reduceTransparency = useReduceTransparency();
  const targetTag = blurTarget?.tag ?? null;
  const sharedGlass = !!NativeGlassDock && canBlurChrome() && !reduceTransparency && targetTag !== null;
  const legacyBlurTarget = NativeGlassDock ? undefined : blurTarget;
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  const selectTab = (next: number) => {
    const clamped = clampIndex(next, TABS.length);
    if (clamped === index) return;
    void select();
    onChange(TABS[clamped]!.key);
  };
  const moveTo = (next: number, velocity = 0) => {
    'worklet';
    const clamped = clampIndex(next, TABS.length);
    settledIndex.value = clamped;
    x.value = reducedMotion ? clamped : withSpring(clamped, { ...lgSpring('lensMove'), velocity: finiteOr(velocity, 0) });
  };
  const swipe = Gesture.Pan()
    .activeOffsetX([-motion.tabGestureActivation, motion.tabGestureActivation])
    .failOffsetY([-motion.tabGestureVerticalTolerance, motion.tabGestureVerticalTolerance])
    .onBegin(() => {
      lift.value = reducedMotion ? 0 : withSpring(1, lgSpring('lensSize'));
    })
    .onStart(() => {
      cancelAnimation(x);
      dragStart.value = x.value;
    })
    .onUpdate((event) => {
      if (reducedMotion) return;
      speed.value = finiteOr(event.velocityX, 0);
      x.value = tabPositionDuringGesture(dragStart.value, event.translationX, tabWidth, TABS.length);
    })
    .onEnd((event, success) => {
      if (!success) {
        moveTo(index);
        return;
      }
      const position = reducedMotion ? tabPositionDuringGesture(dragStart.value, event.translationX, tabWidth, TABS.length) : x.value;
      const next = tabIndexAfterGesture(position, reducedMotion ? 0 : event.velocityX, tabWidth, TABS.length);
      moveTo(next, tabVelocityForSpring(event.velocityX, tabWidth));
      if (next !== index) runOnJS(selectTab)(next);
    })
    .onFinalize(() => {
      lift.value = reducedMotion ? 0 : withSpring(0, lgSpring('lensSize'));
      speed.value = reducedMotion ? 0 : withSpring(0, lgSpring('lensSize'));
    });

  useEffect(() => {
    // 在动画线程核对路由，避免 JS 同步等待滑块位置或重启手势弹簧。
    scheduleOnUI(() => {
      'worklet';
      if (settledIndex.value !== index || reducedMotion) moveTo(index);
    });
  }, [index, reducedMotion]);

  const pillStyle = useAnimatedStyle(() => {
    const { translateX, scaleX, scaleY } = tabLens(x.value, tabWidth, TABS.length,
      reducedMotion ? 0 : lift.value, reducedMotion ? 0 : speed.value);
    return { transform: [{ translateX }, { scaleX }, { scaleY }] };
  });
  const searchStyle = useAnimatedStyle(() => ({
    opacity: reducedMotion ? 1 : interpolate(searchPressed.value, [0, 1], [1, motion.pressOpacity], Extrapolation.CLAMP),
    transform: [{ scale: reducedMotion ? 1 : interpolate(searchPressed.value, [0, 1], [1, motion.pressScale], Extrapolation.CLAMP) }],
  }));
  const dockBottom = Math.max(bottom, layout.tabBarInsetBottom / 2);
  const fade = layout.panelGap * 2;
  const scrimHeight = dockBottom + layout.lgTabBarHeight + fade;
  const dockStyle = useDockStyle(hidden, value === 'today', scrimHeight, reducedMotion);
  const dockWidth = barWidth + (onSearch ? 10 + layout.tabDetachedCircle : 0);
  const translucent = !reduceTransparency && canBlurChrome() &&
    (sharedGlass || Platform.OS === 'ios' || Boolean(legacyBlurTarget?.current));

  if (keyboardVisible) return null;
  return (
    <Animated.View pointerEvents="box-none" style={[styles.tabWrap, dockStyle, { paddingBottom: dockBottom, paddingLeft: left, paddingRight: right }]}>
      <LinearGradient
        pointerEvents="none"
        colors={[withAlpha(c.canvas, 0), withAlpha(c.canvas, translucent ? 0.26 : 0.92),
          withAlpha(c.canvas, translucent ? 0.64 : 0.98), c.canvas]}
        locations={[0, fade / scrimHeight, (fade + layout.lgTabBarHeight) / scrimHeight, 1]}
        style={[styles.tabScrim, { height: scrimHeight }]}
      />
      <View pointerEvents="box-none" style={[styles.dockRow, { width: dockWidth }]}>
      {sharedGlass && NativeGlassDock ? (
        <NativeGlassDock pointerEvents="none" style={StyleSheet.absoluteFill} targetTag={targetTag!}
          panelWidth={barWidth} blurRadius={chromeBlurRadius()} dark={isDark} tintColor={isDark ? c.well : c.markerRing} />
      ) : null}
      <GestureDetector gesture={swipe}><View collapsable={false}>
      <GlassSurface tone="floating" material="regular" allowBlur style={[styles.tabBar, { width: barWidth }]} blurTarget={legacyBlurTarget} externalGlass={sharedGlass}>
        <Animated.View
          pointerEvents="none"
          style={[styles.tabPill, { width: tabWidth, borderRadius: radius.capsule,
            backgroundColor: reduceTransparency ? c.well : c.lgHighlight,
            borderColor: c.lgSeparator, borderTopColor: c.lgSpecular }, pillStyle]}
        >
          {translucent && <LinearGradient pointerEvents="none" colors={[c.lgPill, c.lgInnerLift, c.lgHighlight]}
            start={{ x: 0.25, y: 0 }} end={{ x: 0.75, y: 1 }} style={StyleSheet.absoluteFill} />}
        </Animated.View>
        {TABS.map((t, itemIndex) => {
          return (
            <TabButton
              key={t.key}
              item={t}
              itemIndex={itemIndex}
              position={x}
              selected={t.key === value}
              reducedMotion={reducedMotion}
              onPress={() => {
                if (t.key === value) return;
                scheduleOnUI(moveTo, itemIndex);
                void select();
                onChange(t.key);
              }}
            />
          );
        })}
      </GlassSurface>
      </View></GestureDetector>

      {onSearch ? (
        <Pressable
          onPress={onSearch}
          onHoverIn={() => setSearchHovered(true)}
          onHoverOut={() => setSearchHovered(false)}
          onFocus={() => setSearchFocused(true)}
          onBlur={() => setSearchFocused(false)}
          onPressIn={() => { searchPressed.value = reducedMotion ? 1 : withSpring(1, lgSpring('held')); }}
          onPressOut={() => {
            searchPressed.value = reducedMotion ? 0 : withSpring(0, lgSpring('release'));
          }}
          accessibilityLabel="城市"
          accessibilityRole="button"
          style={[
            styles.detached,
            searchHovered ? { backgroundColor: c.lgHighlight } : null,
            searchFocused ? { outlineWidth: 2, outlineColor: c.tint } : null,
          ]}
        >
          <Animated.View style={searchStyle}>
            <GlassSurface tone="floating" material="clear" allowBlur style={styles.detachedCircle} blurTarget={legacyBlurTarget} externalGlass={sharedGlass}>
              <Icon name="search" size={24} color={c.lgLabel} />
            </GlassSurface>
          </Animated.View>
        </Pressable>
      ) : null}
      </View>
    </Animated.View>
  );
}

/* ---------------- 弹层 ---------------- */

type SheetProps = {
  visible: boolean;
  onClose: () => void;
  title: string;
  summary?: string;
  returnFocusRef?: RefObject<ComponentRef<typeof View> | null>;
  blurTarget?: RefObject<ComponentRef<typeof View> | null>;
  children: ReactNode;
};

export function Sheet(props: SheetProps) {
  const { visible, returnFocusRef } = props;
  const [mounted, setMounted] = useState(visible);
  const wasMounted = useRef(mounted);
  useEffect(() => {
    const restore = wasMounted.current && !mounted && !visible;
    wasMounted.current = mounted;
    if (restore && returnFocusRef?.current) {
      AccessibilityInfo.sendAccessibilityEvent(returnFocusRef.current, 'focus');
    }
  }, [mounted, visible, returnFocusRef]);

  // 退出动画结束后释放手势和动画，不再订阅主题、窗口及场景背景。
  if (visible && !mounted) setMounted(true);
  return mounted ? <MountedSheet {...props} setMounted={setMounted} /> : null;
}

function MountedSheet({ visible, onClose, title, summary, blurTarget, children, setMounted }: SheetProps & {
  setMounted: (mounted: boolean) => void;
}) {
  const { c, isDark } = useTheme();
  const reduced = useMotionPreference();
  const reduceTransparency = useReduceTransparency();
  const { bottom, top, left, right } = useSafeAreaInsets();
  const { height, width, fontScale } = useWindowDimensions();
  const sceneTarget = useSceneCaptureTarget();
  const heading = useRef<ComponentRef<typeof Text>>(null);
  const [backdropTag, setBackdropTag] = useState<number | null>(null);
  const nativeBackdrop = Platform.OS === 'android' && supportsNativeBackdrop && !reduceTransparency;
  const hasBackdrop = (Platform.OS === 'ios' && canBlurChrome() && !reduceTransparency) || (nativeBackdrop && backdropTag !== null);
  const progress = useSharedValue(visible && reduced ? 1 : 0);
  const drag = useSharedValue(0);
  const dragStart = useSharedValue(0);
  const sheetWidth = boundedSheetWidth(width, left + right + layout.pageMarginHero * 2);
  const sheetMaxHeight = Math.max(0, Math.min(height * 0.86, height - top - bottom - layout.panelGap * 2));
  const stacked = fontScale > 1.25 || sheetWidth < 320;

  useLayoutEffect(() => {
    if (visible) {
      drag.value = 0;
      progress.value = reduced ? 1 : withSpring(1, { duration: motion.duration.base, dampingRatio: motion.tabPillDampingRatio });
      return;
    }
    if (reduced) {
      progress.value = 0;
      setMounted(false);
      return;
    }
    // 松手后从当前拖动位置淡出。重开时忽略已排入 JS 队列的旧关闭回调。
    let active = true;
    const finishClose = () => { if (active) setMounted(false); };
    progress.value = withTiming(0, { duration: motion.duration.fast, easing: Easing.out(Easing.cubic) }, (finished) => {
      if (finished) runOnJS(finishClose)();
    });
    return () => { active = false; };
  }, [drag, progress, reduced, setMounted, visible]);

  useLayoutEffect(() => {
    if (!nativeBackdrop) {
      setBackdropTag(null);
      return;
    }
    const node = blurTarget?.current ?? sceneTarget;
    setBackdropTag(node ? findNodeHandle(node) ?? null : null);
  }, [blurTarget, nativeBackdrop, sceneTarget]);

  const pan = Gesture.Pan()
    .activeOffsetY([-8, 8])
    .failOffsetX([-28, 28])
    .onBegin(() => { dragStart.value = finiteOr(drag.value, 0); })
    .onUpdate((event) => {
      if (!reduced) drag.value = sheetDragOffset(dragStart.value, event.translationY);
    })
    .onEnd((event, success) => {
      if (!success) return;
      if (sheetShouldClose(reduced ? event.translationY : drag.value, event.velocityY)) {
        runOnJS(onClose)();
        return;
      }
      drag.value = reduced
        ? 0
        : withSpring(0, { duration: motion.duration.base, dampingRatio: motion.tabPillDampingRatio });
    })
    .onFinalize((_event, success) => {
      if (!success) {
        drag.value = reduced
          ? 0
          : withSpring(0, { duration: motion.duration.base, dampingRatio: motion.tabPillDampingRatio });
      }
    });

  const sheetStyle = useAnimatedStyle(() => {
    const remaining = reduced ? 0 : 1 - finiteOr(progress.value, 0);
    const offset = reduced ? 0 : finiteOr(drag.value, 0);
    const pull = Math.min(1, offset / Math.max(1, sheetMaxHeight));
    return {
      opacity: Math.max(0, Math.min(1, 1 - remaining)),
      transform: [
        { translateY: remaining * motion.panelEnterRise + offset },
        { scale: 1 - (motion.pressScale - 1) * (remaining + pull) },
      ],
    };
  });
  const scrimStyle = useAnimatedStyle(() => ({ opacity: reduced ? 1 : Math.max(0, Math.min(1, progress.value)) }));

  return (
    <Modal transparent hardwareAccelerated visible animationType="none" onRequestClose={onClose}
      statusBarTranslucent navigationBarTranslucent
      supportedOrientations={['portrait', 'portrait-upside-down', 'landscape']}
      onShow={() => {
        if (visible && heading.current) AccessibilityInfo.sendAccessibilityEvent(heading.current, 'focus');
      }}>
      <GestureHandlerRootView style={styles.modalRoot}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalRoot}
          onKeyDown={(event) => { if (event.nativeEvent.key === 'Escape') onClose(); }}
          onAccessibilityEscape={onClose}
        >
          <Animated.View style={[styles.scrim, scrimStyle]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {nativeBackdrop && backdropTag !== null ? (
              <GlassBackdrop targetTag={backdropTag} dark={isDark} tintColor={isDark ? c.well : c.markerRing} fallbackColor={c.canvas} />
            ) : null}
            {Platform.OS === 'ios' && hasBackdrop ? (
              <BlurView pointerEvents="none" intensity={chromeBlurRadius()} tint={isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
            ) : null}
            <Pressable accessible={false} onPress={onClose}
              style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(c.canvas, hasBackdrop ? 0.32 : 0.58) }]} />
          </Animated.View>
          <View pointerEvents="box-none" style={[styles.sheetAnchor, {
            paddingTop: top + layout.panelGap,
            paddingBottom: bottom + layout.panelGap,
            paddingLeft: left,
            paddingRight: right,
          }]}>
            <Animated.View accessibilityViewIsModal style={[styles.sheet, { width: sheetWidth, maxHeight: sheetMaxHeight }, sheetStyle]}>
              <GlassSurface
                tone="sheet"
                material="regular"
                allowBlur
                frostedBackdrop={hasBackdrop}
                surfaceColor={hasBackdrop ? c.glass : withAlpha(isDark ? c.well : c.markerRing, reduceTransparency ? 1 : 0.96)}
                shapeRadius={radius.sheet}
                style={styles.sheet}
                containerStyle={styles.sheet}
              >
                <ScrollView
                  style={styles.sheetScroll}
                  contentContainerStyle={{ paddingBottom: layout.panelPadY }}
                  keyboardShouldPersistTaps="handled"
                  alwaysBounceVertical={false}
                >
                  <GestureDetector gesture={pan}>
                    <View style={[styles.sheetHead, { paddingHorizontal: layout.panelPadX }]}>
                      <View style={[styles.sheetHeadText, stacked && styles.sheetHeadStacked]}>
                        <Text ref={heading} accessible accessibilityRole="header" style={[font('statement'), { color: c.ink }]}>{title}</Text>
                        {summary ? (
                          <Text style={[font('note'), { color: c.ink2, flexShrink: 1, textAlign: stacked ? 'left' : 'right' }]}>
                            {summary}
                          </Text>
                        ) : null}
                      </View>
                      <GlassPressable
                        onPress={onClose}
                        accessibilityLabel="关闭"
                        accessibilityRole="button"
                        shapeRadius={radius.circle}
                        tone="control"
                        hitSlop={6}
                        style={styles.sheetClose}
                      >
                        <Icon name="close" size={16} color={c.ink2} />
                      </GlassPressable>
                    </View>
                  </GestureDetector>
                  {children}
                </ScrollView>
              </GlassSurface>
            </Animated.View>
          </View>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}

/* ---------------- 主按钮 ---------------- */

export function PrimaryButton({
  label,
  icon,
  onPress,
  disabled = false,
  accessibilityRole = 'button',
  accessibilityState,
}: {
  label: string;
  icon?: IconName;
  onPress?: () => void;
  disabled?: boolean;
  accessibilityRole?: 'button' | 'togglebutton';
  accessibilityState?: ViewProps['accessibilityState'];
}) {
  const { c, isDark } = useTheme();
  const reduced = useMotionPreference();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const press = useSharedValue(0);
  const pressIn = () => {
    press.value = reduced ? 1 : withSpring(1, lgSpring('held'));
  };
  const pressOut = () => {
    press.value = reduced ? 0 : withSpring(0, lgSpring('release'));
  };
  const width = useSharedValue<number>(COMPONENT_MAX_WIDTH);
  const motionStyle = useAnimatedStyle(() => {
    const p = reduced ? 0 : press.value;
    const { scaleX, scaleY } = glassPressScale(width.value, layout.primaryButtonHeight, p);
    return { transform: [{ scaleX }, { scaleY }] };
  });
  const shineStyle = useAnimatedStyle(() => ({
    opacity: press.value * (isDark ? 0.24 : 0.38),
    transform: [{ translateX: reduced ? 0 : (press.value - 1) * width.value }],
  }));
  const labelStyle = useAnimatedStyle(() => ({ opacity: reduced ? 1 : 1 - press.value * (1 - motion.pressOpacity) }));
  return (
    <Pressable
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onPressIn={pressIn}
      onPressOut={pressOut}
      accessibilityRole={accessibilityRole}
      accessibilityState={{ ...(accessibilityState ?? {}), disabled: disabled || Boolean(accessibilityState?.disabled) }}
      disabled={disabled}
      style={styles.primaryPress}
      onLayout={event => { width.value = positiveSize(event.nativeEvent.layout.width, COMPONENT_MAX_WIDTH); }}
    >
      <Animated.View style={[styles.primary, { backgroundColor: c.glow, borderColor: withAlpha(c.markerRing, isDark ? 0.30 : 0.58) }, disabled && { opacity: motion.pressDisabledOpacity }, motionStyle]}>
        <LinearGradient
          pointerEvents="none"
          colors={[
            withAlpha(c.markerRing, isDark ? 0.24 : 0.52),
            withAlpha(c.markerRing, 0.04),
            withAlpha(c.ink, isDark ? 0.14 : 0.06),
          ]}
          locations={[0, 0.48, 1]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        {hovered ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: c.lgHighlight }]} /> : null}
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, shineStyle]}>
          <LinearGradient colors={[withAlpha(c.markerRing, 0), c.markerRing, withAlpha(c.markerRing, 0)]}
            start={{ x: 0.15, y: 0 }} end={{ x: 0.85, y: 1 }} style={StyleSheet.absoluteFill} />
        </Animated.View>
        <Animated.View style={[styles.primaryContent, labelStyle]}>
          {icon ? <Icon name={icon} size={17} color={sys.text.onGlow} /> : null}
          <Text style={[font('button'), { color: sys.text.onGlow, marginLeft: icon ? layout.lgButtonGap : 0 }]}>{label}</Text>
        </Animated.View>
      </Animated.View>
      {focused ? <View pointerEvents="none" style={[styles.primaryFocus, { borderColor: c.tint }]} /> : null}
    </Pressable>
  );
}

/* ---------------- styles ---------------- */

const styles = StyleSheet.create({
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.pageMarginHero,
    marginTop: 8,
    gap: 10,
  },
  cityWrap: { flexShrink: 1 },
  pill: {
    height: layout.toolbarPillHeight,
    borderRadius: radius.capsule,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: layout.lgButtonPadding,
    maxWidth: 220,
  },
  circle: {
    width: layout.toolbarCircle,
    height: layout.toolbarCircle,
    borderRadius: radius.circle,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  tabWrap: {
    position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 50,
    paddingTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  tabScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  dockRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tabBar: {
    height: layout.lgTabBarHeight,
    borderRadius: radius.capsule,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 4,
  },
  tabPill: { position: 'absolute', top: 4, bottom: 4, left: 4, overflow: 'hidden', borderWidth: stroke.rim },
  tabItem: { flex: 1, alignItems: 'center', justifyContent: 'center', height: '100%', borderWidth: 2, borderColor: 'transparent', borderRadius: radius.capsule },
  tabContent: { alignItems: 'center', justifyContent: 'center' },
  tabIcon: { width: layout.tabGlyph, height: layout.tabGlyph },
  tabIconLayer: { alignItems: 'center', justifyContent: 'center' },
  detached: { borderRadius: radius.circle },
  detachedCircle: {
    width: layout.tabDetachedCircle,
    height: layout.tabDetachedCircle,
    borderRadius: radius.circle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalRoot: { flex: 1 },
  scrim: StyleSheet.absoluteFill,
  sheetAnchor: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sheet: {
    flexShrink: 1,
  },
  sheetHead: {
    paddingTop: layout.panelPadY,
    flexDirection: 'row',
    alignItems: 'center',
    gap: layout.panelGapTight,
    paddingBottom: layout.panelGapTight,
  },
  sheetHeadText: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: layout.panelGapTight,
  },
  sheetHeadStacked: {
    flexDirection: 'column',
    alignItems: 'flex-start',
  },
  sheetClose: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetScroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  primaryPress: {
    width: '100%',
    maxWidth: COMPONENT_MAX_WIDTH,
    alignSelf: 'center',
  },
  primaryFocus: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderWidth: 2,
    borderRadius: radius.capsule,
  },
  primary: {
    height: layout.primaryButtonHeight,
    borderRadius: radius.capsule,
    borderWidth: stroke.rim,
    overflow: 'hidden',
  },
  primaryContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

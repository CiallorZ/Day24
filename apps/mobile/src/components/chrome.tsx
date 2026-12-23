/**
 * 浮空 chrome：工具条胶囊/圆、胶囊标签栏、底部弹层。
 * 这三处是**唯一允许真模糊**的地方（docs/06 §2.2），并且按设备档位收敛半径。
 */
import { useEffect, useLayoutEffect, useState, type ReactNode, type RefObject, type ComponentRef } from 'react';
import { AccessibilityInfo, findNodeHandle, Keyboard, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle, type ViewProps } from 'react-native';
import { requireNativeView } from 'expo';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, Easing, Extrapolation, interpolate, interpolateColor, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { layout, motion, radius, stroke, sys } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { font } from '@/design/typography';
import { Icon, type IconName } from '@/design/icons';
import { glassShadow } from '@/design/elevation';
import { withAlpha } from '@/lib/color';
import { canBlurChrome, chromeBlurRadius } from '@/lib/deviceTier';
import { select } from '@/lib/haptics';
import { tabIndexAfterGesture, tabPositionDuringGesture } from '@/lib/tabMotion';

/* ---------------- 玻璃底：chrome 专用 ---------------- */

function useReduceTransparency() {
  const [reduceTransparency, setReduceTransparency] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceTransparencyEnabled().then(setReduceTransparency);
    const subscription = AccessibilityInfo.addEventListener('reduceTransparencyChanged', setReduceTransparency);
    return () => subscription.remove();
  }, []);
  return reduceTransparency;
}

type GlassDockProps = ViewProps & { targetTag: number; panelWidth: number; dark: boolean; tintColor: string };
const NativeGlassDock = Platform.OS === 'android' && Number(Platform.Version) >= 33
  ? requireNativeView<GlassDockProps>('Day24Glass') : null;

function GlassSurface({ children, style, blurTarget, externalGlass = false }: { children: ReactNode; style?: StyleProp<ViewStyle>; blurTarget?: RefObject<ComponentRef<typeof View> | null>; externalGlass?: boolean }) {
  const { c, isDark } = useTheme();
  const reduceTransparency = useReduceTransparency();
  const base = [
    styles.glass,
    { borderColor: c.rimLow, borderTopColor: c.rim, ...glassShadow(c.ink, isDark) },
    style,
  ];
  if (externalGlass) return <View style={base}>{children}</View>;
  if (reduceTransparency) return <View style={[...base, { backgroundColor: isDark ? c.well : c.markerRing }]}>{children}</View>;
  if (Platform.OS === 'ios' && isLiquidGlassAvailable() && isGlassEffectAPIAvailable()) {
    return <GlassView glassEffectStyle="regular" colorScheme={isDark ? 'dark' : 'light'} style={[...base, { backgroundColor: 'transparent' }]}>{children}</GlassView>;
  }
  // Share a single RenderNode target across both floating surfaces. Retain the
  // composited material on older and low-memory Android devices.
  const androidBlur = Platform.OS === 'android' && Number(Platform.Version) >= 31 && canBlurChrome() && !!blurTarget?.current;
  const nativeBlur = Platform.OS === 'ios' || androidBlur;
  return (
    <View style={[...base, { backgroundColor: nativeBlur ? c.glassClear : withAlpha(isDark ? c.well : c.markerRing, 0.9) }]}>
      {nativeBlur ? <BlurView pointerEvents="none" blurTarget={blurTarget} blurMethod="dimezisBlurViewSdk31Plus" intensity={chromeBlurRadius()} blurReductionFactor={2} tint={isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} /> : null}
      {nativeBlur ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(isDark ? c.well : c.markerRing, 0.46) }]} /> : null}
      <LinearGradient pointerEvents="none" colors={[withAlpha(c.markerRing, isDark ? 0.09 : 0.38), withAlpha(c.markerRing, 0), withAlpha(c.markerRing, isDark ? 0.025 : 0.12)]} locations={[0, 0.48, 1]} style={StyleSheet.absoluteFill} />
      {children}
    </View>
  );
}

/* ---------------- 工具条 ---------------- */

export function Toolbar({
  city,
  onCityPress,
  back,
  actions,
}: {
  city?: string;
  onCityPress?: () => void;
  back?: () => void;
  actions: Array<{ icon: IconName; onPress: () => void; label: string }>;
}) {
  const { c } = useTheme();
  return (
    <View style={styles.toolbar}>
      {back ? (
        <Pressable
          onPress={back}
          accessibilityLabel="返回"
          style={({ pressed }) => [styles.circleWrap, pressed && { opacity: motion.pressOpacity }]}
        >
          <GlassSurface style={styles.circle}>
            <Icon name="back" size={layout.toolbarGlyph} color={c.ink} />
          </GlassSurface>
        </Pressable>
      ) : (
        <Pressable
          onPress={onCityPress}
          accessibilityRole="button"
          accessibilityLabel={`当前城市 ${city ?? ''}，点按切换`}
          style={({ pressed }) => [styles.cityWrap, pressed && { opacity: motion.pressOpacity }]}
        >
          <GlassSurface style={styles.pill}>
            <Icon name="pin" size={20} color={c.tint} />
            <Text style={[font('panelTitle'), { color: c.ink, marginLeft: 8, flexShrink: 1 }]} numberOfLines={1}>
              {city ?? '当前位置'}
            </Text>
          </GlassSurface>
        </Pressable>
      )}

      <View style={{ flexDirection: 'row', gap: 10, flexShrink: 0 }}>
        {actions.map((a) => (
          <Pressable
            key={a.label}
            onPress={a.onPress}
            accessibilityLabel={a.label}
            style={({ pressed }) => [styles.circleWrap, pressed && { opacity: motion.pressOpacity }]}
          >
            <GlassSurface style={styles.circle}>
              <Icon name={a.icon} size={layout.toolbarGlyph} color={c.ink} />
            </GlassSurface>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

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
  const pressed = useSharedValue(0);
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: reducedMotion ? 0 : interpolate(position.value, [itemIndex - 1, itemIndex, itemIndex + 1], [1, 0, 1], Extrapolation.CLAMP) },
      { scale: reducedMotion ? 1 : interpolate(position.value, [itemIndex - 1, itemIndex, itemIndex + 1], [0.94, 1, 0.94], Extrapolation.CLAMP) * interpolate(pressed.value, [0, 1], [1, motion.pressScale], Extrapolation.CLAMP) },
    ],
  }));
  const labelStyle = useAnimatedStyle(() => ({
    color: interpolateColor(position.value, [itemIndex - 1, itemIndex, itemIndex + 1], [c.ink2, c.tint, c.ink2]),
  }));
  const iconStyle = useAnimatedStyle(() => ({
    opacity: interpolate(position.value, [itemIndex - 1, itemIndex, itemIndex + 1], [1, 0, 1], Extrapolation.CLAMP),
  }));
  const selectedIconStyle = useAnimatedStyle(() => ({
    opacity: interpolate(position.value, [itemIndex - 1, itemIndex, itemIndex + 1], [0, 1, 0], Extrapolation.CLAMP),
  }));
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={`${item.label}${selected ? '，已选中' : ''}`}
      accessibilityState={{ selected }}
      onPress={onPress}
      onPressIn={() => { pressed.value = withTiming(1, { duration: motion.duration.instant }); }}
      onPressOut={() => { pressed.value = withTiming(0, { duration: motion.duration.fast }); }}
      style={styles.tabItem}
    >
      <Animated.View style={[styles.tabContent, animatedStyle]}>
        <View style={styles.tabIcon}>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.tabIconLayer, iconStyle]}><Icon name={item.icon} size={layout.tabGlyph} color={c.ink2} /></Animated.View>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.tabIconLayer, selectedIconStyle]}><Icon name={item.icon} size={layout.tabGlyph} color={c.tint} /></Animated.View>
        </View>
        <Animated.Text style={[font('tabLabel'), { marginTop: 3 }, labelStyle]}>{item.label}</Animated.Text>
      </Animated.View>
    </Pressable>
  );
}

export function TabBar({
  value,
  onChange,
  onSearch,
  blurTarget,
}: {
  value: TabKey;
  onChange: (k: TabKey) => void;
  onSearch?: () => void;
  blurTarget?: RefObject<ComponentRef<typeof View> | null>;
}) {
  const { c, isDark } = useTheme();
  const { width } = useWindowDimensions();
  const { bottom, left, right } = useSafeAreaInsets();
  const barWidth = Math.min(216, width - left - right - layout.tabBarInsetX * 2 - layout.tabDetachedCircle - 10);
  const tabWidth = (barWidth - 8) / TABS.length;
  const index = Math.max(0, TABS.findIndex((t) => t.key === value));
  const x = useSharedValue(index);
  const dragStart = useSharedValue(index);
  const settledIndex = useSharedValue(index);
  const searchPressed = useSharedValue(0);
  const reducedMotion = useReducedMotion();
  const reduceTransparency = useReduceTransparency();
  const [targetTag, setTargetTag] = useState<number | null>(null);
  useLayoutEffect(() => {
    setTargetTag(blurTarget?.current ? findNodeHandle(blurTarget.current) ?? null : null);
  }, [blurTarget]);
  const sharedGlass = !!NativeGlassDock && canBlurChrome() && !reduceTransparency && targetTag !== null && !!onSearch;
  const legacyBlurTarget = NativeGlassDock ? undefined : blurTarget;
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  const selectTab = (next: number) => {
    if (next === index) return;
    void select();
    onChange(TABS[next]!.key);
  };
  const moveTo = (next: number, velocity = 0) => {
    'worklet';
    settledIndex.value = next;
    x.value = reducedMotion ? next : withSpring(next, {
      duration: motion.tabPillSlide,
      dampingRatio: motion.tabPillDampingRatio,
      velocity,
    });
  };
  const swipe = Gesture.Pan()
    .activeOffsetX([-motion.tabGestureActivation, motion.tabGestureActivation])
    .failOffsetY([-motion.tabGestureVerticalTolerance, motion.tabGestureVerticalTolerance])
    .onBegin(() => {
      cancelAnimation(x);
      dragStart.value = x.value;
    })
    .onUpdate((event) => {
      if (!reducedMotion) x.value = tabPositionDuringGesture(dragStart.value, event.translationX, tabWidth, TABS.length);
    })
    .onEnd((event) => {
      const position = reducedMotion ? tabPositionDuringGesture(dragStart.value, event.translationX, tabWidth, TABS.length) : x.value;
      const next = tabIndexAfterGesture(position, reducedMotion ? 0 : event.velocityX, tabWidth, TABS.length);
      moveTo(next, event.velocityX / tabWidth);
      if (next !== index) runOnJS(selectTab)(next);
    })
    .onFinalize((_event, success) => {
      if (!success) moveTo(index);
    });

  useEffect(() => {
    if (settledIndex.value !== index || reducedMotion) moveTo(index);
  }, [index, reducedMotion]);

  const pillStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * tabWidth }] }));
  const searchStyle = useAnimatedStyle(() => ({
    opacity: reducedMotion ? 1 : interpolate(searchPressed.value, [0, 1], [1, motion.pressOpacity], Extrapolation.CLAMP),
    transform: [{ scale: reducedMotion ? 1 : interpolate(searchPressed.value, [0, 1], [1, motion.pressScale], Extrapolation.CLAMP) }],
  }));

  if (keyboardVisible) return null;
  return (
    <View pointerEvents="box-none" style={[styles.tabWrap, { paddingBottom: Math.max(bottom, layout.tabBarInsetBottom / 2), paddingLeft: left, paddingRight: right }]}>
      <LinearGradient
        pointerEvents="none"
        colors={[withAlpha(c.canvas, 0), withAlpha(c.canvas, 0.9), c.canvas]}
        locations={[0, 0.1, 0.22]}
        style={styles.tabScrim}
      />
      <View pointerEvents="box-none" style={styles.dockRow}>
      {sharedGlass && NativeGlassDock ? <NativeGlassDock pointerEvents="none" style={StyleSheet.absoluteFill} targetTag={targetTag!} panelWidth={barWidth} dark={isDark} tintColor={isDark ? c.well : c.markerRing} /> : null}
      <GestureDetector gesture={swipe}><View collapsable={false}>
      <GlassSurface style={[styles.tabBar, { width: barWidth }]} blurTarget={legacyBlurTarget} externalGlass={sharedGlass}>
        <Animated.View
          pointerEvents="none" style={[styles.tabPill, { width: tabWidth, backgroundColor: withAlpha(c.glow, isDark ? 0.18 : 0.24), borderColor: withAlpha(c.tint, 0.26), borderRadius: radius.capsule }, pillStyle]}
        />
        {TABS.map((t) => {
          const itemIndex = TABS.indexOf(t);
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
                moveTo(itemIndex);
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
          onPressIn={() => { searchPressed.value = withTiming(1, { duration: motion.duration.instant, easing: Easing.out(Easing.cubic) }); }}
          onPressOut={() => { searchPressed.value = withTiming(0, { duration: motion.duration.fast, easing: Easing.out(Easing.cubic) }); }}
          accessibilityLabel="城市"
          style={styles.detached}
        >
          <Animated.View style={searchStyle}>
            <GlassSurface style={styles.detachedCircle} blurTarget={legacyBlurTarget} externalGlass={sharedGlass}>
              <Icon name="search" size={24} color={c.ink} />
            </GlassSurface>
          </Animated.View>
        </Pressable>
      ) : null}
      </View>
    </View>
  );
}

/* ---------------- 弹层 ---------------- */

export function Sheet({
  visible,
  onClose,
  title,
  summary,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  summary?: string;
  children: ReactNode;
}) {
  const { c, isDark } = useTheme();
  const reduced = useReducedMotion();
  const { bottom } = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const y = useSharedValue(1);

  useEffect(() => {
    y.value = withTiming(visible ? 0 : 1, { duration: reduced ? 0 : motion.duration.base, easing: Easing.out(Easing.cubic) });
  }, [visible, y, reduced]);

  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: y.value * 420 }] }));
  if (!visible) return null;

  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Pressable
        style={[styles.scrim, { backgroundColor: withAlpha(isDark ? c.canvas : c.ink, isDark ? 0.48 : 0.18) }]}
        onPress={onClose}
        accessibilityLabel="关闭"
      />
      <Animated.View
        style={[
          styles.sheet,
          sheetStyle,
          { maxHeight: height * 0.85, backgroundColor: withAlpha(isDark ? c.well : c.markerRing, 0.97), borderTopColor: c.rim },
        ]}
      >
        <View style={[styles.grabber, { backgroundColor: c.ink3 }]} />
        <View style={styles.sheetHead}>
          <Text style={[font('statement'), { color: c.ink }]}>{title}</Text>
          {summary ? <Text style={[font('note') as never, { color: c.ink2 }]}>{summary}</Text> : null}
        </View>
        <ScrollView
          style={{ flexGrow: 0 }}
          contentContainerStyle={{ paddingBottom: Math.max(bottom + 12, 24) }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}

/* ---------------- 主按钮 ---------------- */

export function PrimaryButton({ label, icon, onPress, disabled = false }: { label: string; icon?: IconName; onPress?: () => void; disabled?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      style={({ pressed }) => [
        styles.primary,
        {
          backgroundColor: c.glow,
          shadowColor: c.glow,
          transform: [{ scale: pressed ? motion.pressScale : 1 }],
          opacity: disabled ? 0.55 : pressed ? motion.pressOpacity : 1,
        },
      ]}
    >
      {icon ? <Icon name={icon} size={17} color={sys.text.onGlow} /> : null}
      <Text style={[font('button'), { color: sys.text.onGlow, marginLeft: icon ? 8 : 0 }]}>{label}</Text>
    </Pressable>
  );
}

/* ---------------- styles ---------------- */

const styles = StyleSheet.create({
  glass: {
    borderWidth: stroke.rim,
    overflow: 'hidden',
  },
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
    paddingHorizontal: 16,
    maxWidth: 220,
  },
  circleWrap: { borderRadius: radius.circle },
  circle: {
    width: layout.toolbarCircle,
    height: layout.toolbarCircle,
    borderRadius: radius.circle,
    alignItems: 'center',
    justifyContent: 'center',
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
    height: 118,
  },
  dockRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tabBar: {
    height: layout.tabBarHeight,
    borderRadius: radius.capsule,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 4,
  },
  tabPill: { position: 'absolute', top: 4, bottom: 4, left: 4, borderWidth: stroke.hairline },
  tabItem: { flex: 1, alignItems: 'center', justifyContent: 'center', height: '100%' },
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
  scrim: StyleSheet.absoluteFill, // 颜色在组件里由 withAlpha(c.ink, .18) 给出
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    borderTopWidth: stroke.rim,
  },
  grabber: { width: 36, height: 5, borderRadius: radius.progress, alignSelf: 'center', marginTop: 8, marginBottom: 12 },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 10,
  },
  primary: {
    height: layout.primaryButtonHeight,
    borderRadius: radius.capsule,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

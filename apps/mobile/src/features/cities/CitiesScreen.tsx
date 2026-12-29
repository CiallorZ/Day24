/**
 * 城市（透明模态玻璃面板）
 * 搜索框 → 已添加城市 → 搜索结果。列表行复用 Row，不做另一套视觉。
 */
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { confirmSlideProgress } from '@/lib/glassGesture';
import { lgSpring } from '@/lib/liquidGlassMotion';
import { useMotionPreference } from '@/lib/useMotionPreference';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  findNodeHandle,
  useWindowDimensions,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  withSpring,
} from 'react-native-reanimated';
import type { Place } from '@day24/contract';
import { layout, motion, radius } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { font } from '@/design/typography';
import { Panel, Row, SectionLabel, T, TextButton } from '@/components/primitives';
import { Toolbar } from '@/components/chrome';
import { GlassSurface, useReduceTransparency } from '@/components/glass';
import { GlassBackdrop, supportsNativeBackdrop } from '@/components/GlassBackdrop';
import { useSceneCaptureTarget } from '@/components/SceneCapture';
import { Atmosphere } from '@/components/Atmosphere';
import { useSettings } from '@/data/store';
import { placeSubtitle, samePlace } from '@/data/placeIdentity';
import { provider } from '@/data/providers';
import { Icon } from '@/design/icons';
import { withAlpha } from '@/lib/color';
import { canBlurChrome, chromeBlurRadius } from '@/lib/deviceTier';
import { boundedSheetWidth } from '@/lib/adaptiveLayout';

function RemoveSlider({ name, confirm }: { name: string; confirm: () => void }) {
  const { c } = useTheme();
  const reduced = useMotionPreference();
  const thumb = layout.controlMinTarget;
  const track = useSharedValue(0);
  const origin = useSharedValue(0);
  const progress = useSharedValue(0);
  const position = useAnimatedStyle(() => ({
    transform: [{ translateX: Math.max(0, track.value - thumb) * progress.value }],
  }));
  const fade = useAnimatedStyle(() => ({ opacity: 1 - progress.value }));
  const slide = Gesture.Pan().activeOffsetX(6).failOffsetY([-10, 10])
    .onBegin(event => { origin.value = event.x; })
    .onUpdate(event => {
      progress.value = confirmSlideProgress(origin.value, event.translationX, track.value, thumb);
    })
    .onEnd((_, success) => { if (success && progress.value >= 0.94) runOnJS(confirm)(); })
    .onFinalize(() => { progress.value = reduced ? 0 : withSpring(0, lgSpring('lensMove')); });
  return (
    <GestureDetector gesture={slide}>
      <View accessible accessibilityRole="button" accessibilityLabel={'确认移除' + name}
        accessibilityActions={[{ name: 'activate' }]}
        onAccessibilityAction={event => { if (event.nativeEvent.actionName === 'activate') confirm(); }}
        onKeyDown={event => { if (event.nativeEvent.key === 'Enter') confirm(); }}
        onLayout={e => { track.value = e.nativeEvent.layout.width; }}
        style={{ flex: 1, minHeight: thumb, justifyContent: 'center', backgroundColor: c.lgTrack, borderRadius: radius.capsule }}>
        <Animated.View style={[{ marginLeft: thumb }, fade]}>
          <T role="callout" color={c.ink} style={{ textAlign: 'center' }}>拖动箭头到最右侧</T>
        </Animated.View>
        <Animated.View style={[{ position: 'absolute', left: 0 }, position]}>
          <GlassSurface tone="control" material="regular"
            style={{ width: thumb, height: thumb, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="chevron" size={18} color={c.alertRed} />
          </GlassSurface>
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

export function CitiesScreen() {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const router = useRouter();
  const { c, isDark } = useTheme();
  const reduced = useMotionPreference();
  const reduceTransparency = useReduceTransparency();
  const sceneTarget = useSceneCaptureTarget();
  const { places, place, locationOptIn, addPlace, setPlace, removePlace, movePlace } = useSettings();
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState<string>();
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState<{ term: string; items: Place[]; failed: boolean }>();
  const [retry, setRetry] = useState(0);
  const [full, setFull] = useState(false);
  const closing = useRef(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [backdropTag, setBackdropTag] = useState<number | null>(null);
  const term = query.trim();
  const searching = term.length > 0;
  // 输入变化后立即隐藏旧结果，避免防抖期间误选上一次搜索的城市。
  const result = search?.term === term ? search : undefined;
  const visiblePlaces = searching ? result?.items ?? [] : places;
  const message = !searching ? '' : !result ? '正在搜索…'
    : result.failed ? '暂时无法搜索，请稍后重试。'
    : !result.items.length ? '没有找到匹配的城市，试试区县名或附近城市。'
    : full ? '常用城市已满（12 个），请先移除一个。' : '';
  const nativeBackdrop = Platform.OS === 'android' && supportsNativeBackdrop && !reduceTransparency;
  const iosBackdrop = Platform.OS === 'ios' && !reduceTransparency && canBlurChrome();
  const hasBackdrop = iosBackdrop || (nativeBackdrop && backdropTag !== null);
  const progress = useSharedValue(0);
  const back = useCallback(() => router.back(), [router]);
  const topGap = insets.top + layout.panelGapTight;
  const bottomGap = (keyboardHeight > 0 ? Math.max(keyboardHeight, insets.bottom) : Math.max(insets.bottom, layout.tabBarInsetBottom)) + layout.panelGapTight;
  const panelWidth = boundedSheetWidth(
    windowWidth,
    insets.left + insets.right + layout.pageMarginList * 2,
  );
  const panelMaxHeight = Math.max(0, windowHeight - topGap - bottomGap);

  useEffect(() => {
    progress.value = reduced ? 1 : withTiming(1, { duration: motion.duration.base, easing: Easing.out(Easing.cubic) });
    return () => cancelAnimation(progress);
  }, [progress, reduced]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const show = Keyboard.addListener('keyboardDidShow', (event) => setKeyboardHeight(event.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardHeight(0));
    return () => { show.remove(); hide.remove(); };
  }, []);

  useLayoutEffect(() => {
    if (!nativeBackdrop || !sceneTarget) {
      setBackdropTag(null);
      return;
    }
    setBackdropTag(findNodeHandle(sceneTarget) ?? null);
  }, [nativeBackdrop, sceneTarget]);

  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    Keyboard.dismiss();
    if (reduced) {
      back();
      return;
    }
    progress.value = withTiming(0, { duration: motion.duration.fast, easing: Easing.in(Easing.cubic) }, (finished) => {
      if (finished) runOnJS(back)();
    });
  }, [back, progress, reduced]);

  const panelStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * 28 }],
  }));
  const scrimStyle = useAnimatedStyle(() => ({ opacity: progress.value }));

  useEffect(() => {
    setSearch(undefined);
    setFull(false);
    if (!term) return;
    const ctrl = new AbortController();
    const id = setTimeout(async () => {
      try {
        const items = await provider.search(term, ctrl.signal);
        if (!ctrl.signal.aborted) setSearch({ term, items, failed: false });
      } catch (error) {
        if (ctrl.signal.aborted) return;
        console.warn('城市搜索失败', error instanceof Error ? error.name : '未知错误');
        setSearch({ term, items: [], failed: true });
      }
    }, 250);
    return () => {
      clearTimeout(id);
      ctrl.abort();
    };
  }, [term, retry]);

  return (
    <View
      style={{ flex: 1 }}
      onKeyDown={(event) => { if (event.nativeEvent.key === 'Escape') close(); }}
      onAccessibilityEscape={close}
    >
      <GlassBackdrop
        targetTag={nativeBackdrop ? backdropTag : null}
        dark={isDark}
        tintColor={isDark ? c.well : c.markerRing}
        fallbackColor={nativeBackdrop ? c.canvas : undefined}
      />
      {iosBackdrop ? (
        <BlurView
          pointerEvents="none"
          intensity={chromeBlurRadius()}
          tint={isDark ? 'dark' : 'light'}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(c.canvas, hasBackdrop ? 0.24 : 0.52) }, scrimStyle]}
      />
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: hasBackdrop ? 0.38 : 0.72 }]}>
        <Atmosphere variant="quiet" transparent />
      </View>
      <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityRole="button" accessibilityLabel="关闭城市选择" />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        pointerEvents="box-none"
        style={[styles.modalBody, { paddingTop: topGap, paddingBottom: bottomGap, paddingLeft: insets.left, paddingRight: insets.right }]}
      >
        <Animated.View style={[styles.panelWrap, { width: panelWidth, maxHeight: panelMaxHeight }, panelStyle]}>
          <GlassSurface
            tone="sheet"
            material="regular"
            allowBlur
            frostedBackdrop={hasBackdrop}
            surfaceColor={withAlpha(isDark ? c.well : c.canvas, hasBackdrop ? 0.64 : 0.97)}
            shapeRadius={radius.heroPanel}
            style={[styles.panel, { maxHeight: panelMaxHeight }]}
            containerStyle={{ width: '100%', maxHeight: panelMaxHeight }}
          >
            <ScrollView
              style={styles.scroll}
              contentContainerStyle={{ paddingTop: 2, paddingBottom: layout.panelPadY + 8 }}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              showsVerticalScrollIndicator={false}
            >
              <Toolbar
                back={close}
                actions={[
                  { icon: 'pin', label: '天气位置', onPress: () => router.push('/permission') },
                  { icon: 'settings', label: '设置', onPress: () => router.push('/settings') },
                ]}
              />
              <View style={{ paddingHorizontal: layout.pageMarginHero, marginTop: 18 }}>
                <T role="largeTitle">城市</T>
              </View>

              <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: 14 }}>
                <GlassSurface
                  tone="control"
                  material="regular"
                  shapeRadius={radius.capsule}
                  style={[
                    styles.search,
                    searchFocused && {
                      borderColor: withAlpha(c.tint, 0.52),
                      borderTopColor: withAlpha(c.tint, 0.52),
                    },
                  ]}
                >
                  <Icon name="search" size={18} color={searchFocused ? c.tint : c.ink2} />
                  <TextInput
                    value={query}
                    accessibilityLabel="搜索城市或地区"
                    onChangeText={text => { setEditing(false); setRemoving(undefined); setQuery(text); }}
                    onFocus={() => setSearchFocused(true)}
                    onBlur={() => setSearchFocused(false)}
                    autoFocus={!place.id}
                    placeholder="搜索城市或地区"
                    placeholderTextColor={c.ink2}
                    style={[font('rowTitle'), { color: c.ink, flex: 1, minWidth: 0, minHeight: layout.controlMinTarget, marginLeft: 10, paddingVertical: 0 }]}
                    returnKeyType="search"
                    autoCorrect={false}
                  />
                  {query.length > 0 ? (
                    <TextButton label="清除" accessibilityLabel="清除搜索" onPress={() => setQuery('')} />
                  ) : null}
                </GlassSurface>
              </View>

              <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: 12 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: layout.controlMinTarget }}>
                  <SectionLabel>{searching ? '搜索结果' : !places.length ? '输入城市或区县名添加' : '常用城市 · ' + places.length + ' / 12'}</SectionLabel>
                  {!searching && places.length > 1 ? (
                    <TextButton label={editing ? '完成' : '编辑'} onPress={() => {
                      Keyboard.dismiss();
                      setRemoving(undefined);
                      setEditing(value => !value);
                    }} />
                  ) : null}
                </View>
                {message ? <View accessibilityLiveRegion="polite" style={{ marginTop: 8 }}><T role="note">{message}</T></View> : null}
                {result?.failed ? <TextButton label="重新搜索" onPress={() => setRetry(value => value + 1)} /> : null}
                {searching && full ? (
                  <TextButton label="管理常用城市" onPress={() => {
                    Keyboard.dismiss();
                    setQuery('');
                    setEditing(true);
                  }} />
                ) : null}
                {visiblePlaces.length ? <Panel variant="list" padded={false} style={{ marginTop: 6 }}>
                  {visiblePlaces.map((p, i) => {
                    const saved = searching ? places.find(item => samePlace(item, p)) : p;
                    const current = saved?.id === place.id;
                    return (
                      <View key={p.id}>
                        <Row
                          first={i === 0}
                          title={p.name}
                          sub={placeSubtitle(p)}
                          current={current}
                          icon="pin"
                          value={current ? (locationOptIn ? '自动定位' : '当前') : searching && saved ? '已添加' : undefined}
                          chevron={!editing && !current}
                          onPress={editing ? undefined : () => {
                            if (closing.current) return;
                            if (!current && saved) setPlace(saved);
                            if (!saved && !addPlace(p)) {
                              Keyboard.dismiss();
                              setFull(true);
                              return;
                            }
                            close();
                          }}
                        />
                        {editing && places.length > 1 ? (
                          <View style={{ paddingHorizontal: layout.panelPadX, paddingBottom: 8 }}>
                            {removing === p.id ? (
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                <RemoveSlider name={p.name} confirm={() => { setRemoving(undefined); if (places.length === 2) setEditing(false); removePlace(p.id); }} />
                                <TextButton label="取消" onPress={() => setRemoving(undefined)} />
                              </View>
                            ) : (
                              <GlassSurface tone="control" containerStyle={{ alignSelf: 'flex-end' }}
                                style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 4 }}>
                                <TextButton
                                  label="上移"
                                  onPress={() => movePlace(p.id, -1)}
                                  disabled={i === 0}
                                  accessibilityLabel={`上移 ${p.name}`}
                                />
                                <TextButton
                                  label="下移"
                                  onPress={() => movePlace(p.id, 1)}
                                  disabled={i === places.length - 1}
                                  accessibilityLabel={`下移 ${p.name}`}
                                />
                                <TextButton
                                  label="移除"
                                  onPress={() => setRemoving(p.id)}
                                  accessibilityLabel={`从常用城市中移除 ${p.name}`}
                                />
                              </GlassSurface>
                            )}
                          </View>
                        ) : null}
                      </View>
                    );
                  })}
                </Panel> : null}
              </View>
            </ScrollView>
          </GlassSurface>
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  modalBody: {
    flex: 1,
    alignItems: 'center',
  },
  panelWrap: {
    width: '100%',
  },
  panel: {
    flexShrink: 1,
  },
  scroll: {
    flexShrink: 1,
  },
  search: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 8,
  },
});

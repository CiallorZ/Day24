/**
 * 城市（透明模态玻璃面板）
 * 搜索框 → 已添加城市 → 搜索结果。列表行复用 Row，不做另一套视觉。
 */
import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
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
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import type { Place } from '@day24/contract';
import { layout, motion, radius } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { font } from '@/design/typography';
import { Panel, Row, SectionLabel, T } from '@/components/primitives';
import { Toolbar } from '@/components/chrome';
import { GlassSurface, useReduceTransparency } from '@/components/glass';
import { GlassBackdrop, supportsNativeBackdrop } from '@/components/GlassBackdrop';
import { useSceneCaptureTarget } from '@/components/SceneCapture';
import { Atmosphere } from '@/components/Atmosphere';
import { useSettings } from '@/data/store';
import { placeSubtitle } from '@/data/placeIdentity';
import { provider } from '@/data/providers';
import { Icon } from '@/design/icons';
import { withAlpha } from '@/lib/color';
import { canBlurChrome, chromeBlurRadius } from '@/lib/deviceTier';

export function CitiesScreen() {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const router = useRouter();
  const { c, isDark } = useTheme();
  const reduced = useReducedMotion();
  const reduceTransparency = useReduceTransparency();
  const sceneTarget = useSceneCaptureTarget();
  const { places, place, addPlace, setPlace, removePlace, movePlace } = useSettings();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Place[]>([]);
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [backdropTag, setBackdropTag] = useState<number | null>(null);
  const searching = query.trim().length > 0;
  const visiblePlaces = searching ? results : places;
  const nativeBackdrop = Platform.OS === 'android' && supportsNativeBackdrop && !reduceTransparency;
  const hasBackdrop = Platform.OS === 'ios' || (nativeBackdrop && backdropTag !== null);
  const progress = useSharedValue(0);
  const back = useCallback(() => router.back(), [router]);
  const topGap = insets.top + layout.panelGapTight;
  const bottomGap = (keyboardHeight > 0 ? Math.max(keyboardHeight, insets.bottom) : Math.max(insets.bottom, layout.tabBarInsetBottom)) + layout.panelGapTight;
  const panelWidth = Math.min(
    windowWidth - insets.left - insets.right - layout.pageMarginList * 2,
    layout.contentMaxWidthTablet,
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
    setResults([]);
    setMessage('');
    if (query.trim().length === 0) {
      setPending(false);
      return;
    }
    setPending(true);
    const ctrl = new AbortController();
    const id = setTimeout(() => {
      provider
        .search(query.trim(), ctrl.signal)
        .then((items) => {
          if (!ctrl.signal.aborted) {
            setPending(false);
            setResults(items);
            setMessage(items.length ? '' : '暂时没找到这个地方。换一种写法，或试试附近的城市名。');
          }
        })
        .catch(() => {
          if (!ctrl.signal.aborted) {
            setPending(false);
            setMessage('搜索这会儿有点慢，网络恢复后再试一次；已收藏的城市不会受影响。');
          }
        });
    }, 250);
    return () => {
      clearTimeout(id);
      ctrl.abort();
    };
  }, [query]);

  return (
    <View style={{ flex: 1 }}>
      <GlassBackdrop
        targetTag={nativeBackdrop ? backdropTag : null}
        dark={isDark}
        tintColor={isDark ? c.well : c.markerRing}
        fallbackColor={nativeBackdrop ? c.canvas : undefined}
      />
      {Platform.OS === 'ios' && !reduceTransparency && canBlurChrome() ? (
        <BlurView
          pointerEvents="none"
          intensity={chromeBlurRadius()}
          tint={isDark ? 'dark' : 'light'}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(isDark ? c.canvas : c.ink, isDark ? 0.40 : 0.28) }, scrimStyle]}
      />
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: 0.72 }]}>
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
            shapeRadius={radius.heroPanel}
            style={[styles.panel, { maxHeight: panelMaxHeight }]}
            containerStyle={{ width: '100%', maxHeight: panelMaxHeight }}
          >
            <ScrollView
              style={styles.scroll}
              contentContainerStyle={{ paddingBottom: layout.panelPadY + 8 }}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              showsVerticalScrollIndicator={false}
            >
              <Toolbar
                back={close}
                actions={[
                  { icon: 'pin', label: '定位到当前位置', onPress: () => router.push('/permission') },
                  { icon: 'settings', label: '设置', onPress: () => router.push('/settings') },
                ]}
              />

              <View style={{ paddingHorizontal: layout.pageMarginHero, marginTop: 18 }}>
                <T role="largeTitle">城市</T>
                <T role="note" style={{ marginTop: 4 }}>
                  常看的城市留在这里，最多 12 个。
                </T>
              </View>

              <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: 14 }}>
                <GlassSurface
                  tone="control"
                  material="clear"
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
                    onChangeText={setQuery}
                    onFocus={() => setSearchFocused(true)}
                    onBlur={() => setSearchFocused(false)}
                    placeholder="搜索城市或地区"
                    placeholderTextColor={c.ink2}
                    style={[font('rowTitle'), { color: c.ink, flex: 1, marginLeft: 10, paddingVertical: 0 }]}
                    returnKeyType="search"
                    autoCorrect={false}
                  />
                  {query.length > 0 ? (
                    <Pressable
                      onPress={() => setQuery('')}
                      accessibilityRole="button"
                      accessibilityLabel="清除搜索"
                      hitSlop={10}
                    >
                      <T role="caption" color={c.ink2}>清除</T>
                    </Pressable>
                  ) : null}
                </GlassSurface>
              </View>

              <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: 20 }}>
                <SectionLabel>{searching ? '搜索结果' : '常看的城市'}</SectionLabel>
                {searching && pending ? <T role="note" style={{ marginTop: 8 }}>正在查找，稍等片刻。</T> : null}
                {message ? <T role="note" style={{ marginTop: 8 }}>{message}</T> : null}
                {visiblePlaces.length ? <Panel variant="list" padded={false} style={{ marginTop: 6 }}>
                  {visiblePlaces.map((p, i) => (
                    <View key={p.id}>
                      <Row
                        first={i === 0}
                        title={p.name}
                        sub={placeSubtitle(p)}
                        current={p.id === place.id}
                        icon="pin"
                        value={p.id === place.id ? '当前' : undefined}
                        chevron={p.id !== place.id}
                        onPress={() => {
                          if (searching) {
                            if (!addPlace(p)) {
                              setMessage('常用城市已经有 12 个了。先移除一个不常看的，再添加这里吧。');
                              return;
                            }
                          } else setPlace(p);
                          close();
                        }}
                      />
                      {!searching && places.length > 1 ? (
                        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 18, paddingBottom: 8, gap: 12 }}>
                          <Pressable
                            onPress={() => movePlace(p.id, -1)}
                            disabled={i === 0}
                            accessibilityRole="button"
                            accessibilityLabel={`上移 ${p.name}`}
                            style={{ minHeight: layout.controlMinTarget, justifyContent: 'center', opacity: i === 0 ? 0.35 : 1 }}
                          >
                            <T role="caption" color={c.ink2}>上移</T>
                          </Pressable>
                          <Pressable
                            onPress={() => movePlace(p.id, 1)}
                            disabled={i === places.length - 1}
                            accessibilityRole="button"
                            accessibilityLabel={`下移 ${p.name}`}
                            style={{ minHeight: layout.controlMinTarget, justifyContent: 'center', opacity: i === places.length - 1 ? 0.35 : 1 }}
                          >
                            <T role="caption" color={c.ink2}>下移</T>
                          </Pressable>
                          <Pressable
                            onPress={() => removePlace(p.id)}
                            accessibilityRole="button"
                            accessibilityLabel={`从常用城市中移除 ${p.name}`}
                            style={{ minHeight: layout.controlMinTarget, justifyContent: 'center' }}
                          >
                            <T role="caption" color={c.ink2}>移除</T>
                          </Pressable>
                        </View>
                      ) : null}
                    </View>
                  ))}
                </Panel> : null}
              </View>

              {!searching ? (
                <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.panelGap }}>
                  <Panel variant="list" padded={false}>
                    <Row
                      first
                      icon="settings"
                      title="设置与提醒"
                      sub="外观、单位、提醒与数据来源"
                      chevron
                      onPress={() => router.push('/settings')}
                    />
                  </Panel>
                </View>
              ) : null}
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

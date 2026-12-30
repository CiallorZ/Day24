import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, AppState } from 'react-native';
import { Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ScreenBundle } from '@day24/contract';
import { useAdaptiveLayout } from '@/design/adaptive';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { canBlurChrome } from '@/lib/deviceTier';
import { useMotionPreference } from '@/lib/useMotionPreference';
import { GlassPressable, GlassSurface } from './glass';
import { Icon } from '@/design/icons';
import { useTheme } from '@/design/theme';
import { layout, radius, stroke } from '@/design/tokens';
import { alertToolbarAction } from '@/lib/alertActions';
import { activeAlerts, notificationStatus } from '@/lib/alertCenter';
import { withAlpha } from '@/lib/color';
import { dataFreshness } from '@/lib/format';
import { AlertListRow } from './AlertListRow';
import { Toolbar, toolbarContentTop } from './chrome';
import { T } from './primitives';

type Props = {
  width: number;
  city: string;
  data: ScreenBundle;
  now: Date;
  hour12: boolean;
  stale: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function WeatherToolbar({ width, city, data, now, hour12, stale, open, onOpenChange }: Props) {
  const reduced = useMotionPreference();
  const router = useRouter();
  const { c, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height } = useWindowDimensions();
  const { railWidth } = useAdaptiveLayout({ navigationRail: true });
  const alerts = activeAlerts(data.alerts, now);
  const level = alerts[0]?.level;
  const accent = level === 'blue' ? c.alertBlue : level === 'yellow' ? c.alertYellow
    : level === 'orange' ? c.alertOrange : level === 'red' ? c.alertRed : c.tint;
  const status = open ? notificationStatus(
    alerts.length, stale || dataFreshness(data.updatedAt, now, data.place.tz, hour12).stale,
    data.insights?.coverage.alertsAvailable,
  ) : null;
  const close = () => onOpenChange(false);
  // Modal 使用整窗坐标，右边缘与居中内容区里的铃铛对齐。
  const anchor = useRef<ComponentRef<typeof View>>(null);
  const [bottom, setBottom] = useState<number>();
  const show = () => anchor.current?.measureInWindow((_x, y, _w, h) => {
    setBottom(y + h);
    onOpenChange(true);
  });
  const top = Math.max(insets.top, bottom ?? toolbarContentTop(insets.top)) + layout.panelGapTight;
  const gutter = Math.max(0, windowWidth - insets.left - insets.right - railWidth - width) / 2;
  const right = insets.right + gutter + layout.pageMarginHero;
  const cardWidth = Math.min(360, width - layout.pageMarginHero * 2);
  const pageWidth = cardWidth - 2 * stroke.rim;
  const pager = useRef<ComponentRef<typeof ScrollView>>(null);
  const [page, setPage] = useState(0);
  const [paused, setPaused] = useState(false);
  const ids = alerts.map(a => a.id + a.level).join('|');
  useEffect(() => {
    setPage(0);
    setPaused(false);
    pager.current?.scrollTo({ x: 0, animated: false });
  }, [open, ids, cardWidth]);
  useEffect(() => {
    if (!open || paused || reduced || alerts.length < 2) return;
    let reader = true;
    void AccessibilityInfo.isScreenReaderEnabled().then(value => { reader = value; });
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', value => { reader = value; });
    const timer = setInterval(() => {
      if (reader || AppState.currentState !== 'active') return;
      pager.current?.scrollTo({ x: ((page + 1) % alerts.length) * pageWidth, animated: true });
    }, 5500);
    return () => { clearInterval(timer); subscription.remove(); };
  }, [alerts.length, pageWidth, open, page, paused, reduced]);
  const maxHeight = Math.max(0, height - top - insets.bottom - layout.pageMarginList);

  return (
    <>
      <View ref={anchor} collapsable={false}>
        <Toolbar
          city={city}
          onCityPress={() => router.push('/cities')}
          actions={[{
            ...alertToolbarAction(alerts, show),
            badge: alerts.length > 0, badgeColor: accent,
            shakeKey: ids,
          }]}
        />
      </View>
      {open ? (
        <Modal transparent hardwareAccelerated statusBarTranslucent animationType="none" onRequestClose={close}>
          <View style={styles.overlay} onAccessibilityEscape={close}
            onKeyDown={event => { if (event.nativeEvent.key === 'Escape') close(); }}>
            <Pressable accessible={false} onPress={close} style={[StyleSheet.absoluteFill, { backgroundColor: c.shadow }]} />
            <Animated.View entering={reduced ? undefined : FadeInDown.duration(190)} accessibilityViewIsModal style={{ position: 'absolute',
              top, right, maxHeight, width: cardWidth,
            }}>
              <GlassSurface allowBlur material="regular" shapeRadius={radius.panel}
                surfaceColor={withAlpha(isDark ? c.well : c.markerRing, canBlurChrome() ? (isDark ? 0.83 : 0.80) : 0.96)} style={{ maxHeight }}>
              <ScrollView bounces={false} contentContainerStyle={styles.content}>
                <View style={styles.header}>
                  <T role="panelTitle" style={styles.heading}>通知中心</T>
                  {alerts.length > 1 ? <T role="caption" tabularNums>{page + 1} / {alerts.length}</T> : null}
                  <GlassPressable accessibilityLabel="关闭通知中心" onPress={close} style={styles.close}>
                    <Icon name="close" size={16} color={c.ink2} />
                  </GlassPressable>
                </View>
                {status ? <T role="note" color={c.ink2} style={styles.message}>{status}</T> : null}
                <ScrollView horizontal pagingEnabled ref={pager} showsHorizontalScrollIndicator={false}
                  onTouchStart={() => setPaused(true)}
                  onMomentumScrollEnd={event => setPage(Math.round(event.nativeEvent.contentOffset.x / pageWidth))}>
                {alerts.map((alert) => (
                  <View key={alert.id} style={{ width: pageWidth }} accessibilityElementsHidden={alerts[page]?.id !== alert.id} importantForAccessibility={alerts[page]?.id === alert.id ? 'auto' : 'no-hide-descendants'}>
                  <AlertListRow first alert={alert}
                    timezone={data.place.tz} hour12={hour12} onPress={() => {
                      close();
                      router.push({ pathname: '/alert/[id]', params: { id: alert.id } });
                    }} />
                  </View>
                ))}
                </ScrollView>
              </ScrollView>
              </GlassSurface>
            </Animated.View>
          </View>
        </Modal>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1 },
  content: { paddingVertical: 6 },
  header: { flexDirection: 'row', alignItems: 'center', paddingLeft: layout.panelPadX, paddingRight: 6 },
  heading: { flex: 1 },
  close: { width: layout.controlMinTarget, height: layout.controlMinTarget, borderRadius: radius.circle, alignItems: 'center', justifyContent: 'center' },
  message: { paddingHorizontal: layout.panelPadX, paddingBottom: layout.panelGapTight },
});

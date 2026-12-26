import { Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ScreenBundle } from '@day24/contract';
import { useAdaptiveLayout } from '@/design/adaptive';
import { glassShadow } from '@/design/elevation';
import { Icon } from '@/design/icons';
import { useTheme } from '@/design/theme';
import { layout, radius, stroke } from '@/design/tokens';
import { alertToolbarAction } from '@/lib/alertActions';
import { activeAlerts, notificationStatus } from '@/lib/alertCenter';
import { withAlpha } from '@/lib/color';
import { dataFreshness } from '@/lib/format';
import { AlertListRow } from './AlertListRow';
import { FloatingToolbar, toolbarContentTop } from './chrome';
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
  const top = toolbarContentTop(insets.top) + layout.panelGapTight;
  const gutter = Math.max(0, windowWidth - insets.left - insets.right - railWidth - width) / 2;
  const right = insets.right + gutter + layout.pageMarginHero;
  const maxHeight = Math.max(0, height - top - insets.bottom - layout.pageMarginList);

  return (
    <>
      <FloatingToolbar
        width={width}
        city={city}
        onCityPress={() => router.push('/cities')}
        actions={[{
          ...alertToolbarAction(alerts, () => onOpenChange(true)),
          color: alerts.length ? accent : c.lgLabel, badge: alerts.length > 0,
          tint: alerts.length ? withAlpha(accent, 0.22) : undefined,
        }]}
      />
      {open ? (
        <Modal transparent statusBarTranslucent animationType="none" onRequestClose={close}>
          <View style={styles.overlay} onAccessibilityEscape={close}
            onKeyDown={event => { if (event.nativeEvent.key === 'Escape') close(); }}>
            <Pressable accessible={false} onPress={close} style={[StyleSheet.absoluteFill, { backgroundColor: c.shadow }]} />
            <View accessibilityViewIsModal style={[styles.popover, {
              top, right, maxHeight, width: Math.min(360, width - layout.pageMarginHero * 2),
              backgroundColor: isDark ? c.well : c.markerRing, borderColor: c.hairline,
              ...glassShadow(c.ink, isDark),
            }]}>
              <ScrollView bounces={false} contentContainerStyle={styles.content}>
                <View style={styles.header}>
                  <T role="panelTitle" style={styles.heading}>通知中心</T>
                  <Pressable accessibilityRole="button" accessibilityLabel="关闭通知中心" onPress={close}
                    style={({ pressed }) => [styles.close, pressed && { backgroundColor: c.lgHighlight }]}>
                    <Icon name="close" size={16} color={c.ink2} />
                  </Pressable>
                </View>
                {status ? <T role="note" color={c.ink2} style={styles.message}>{status}</T> : null}
                {alerts.map((alert, index) => (
                  <AlertListRow key={alert.id} first={index === 0} alert={alert}
                    timezone={data.place.tz} hour12={hour12} onPress={() => {
                      close();
                      router.push({ pathname: '/alert/[id]', params: { id: alert.id } });
                    }} />
                ))}
              </ScrollView>
            </View>
          </View>
        </Modal>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1 },
  popover: { position: 'absolute', borderRadius: radius.panel, borderWidth: stroke.hairline, overflow: 'hidden' },
  content: { paddingVertical: 6 },
  header: { flexDirection: 'row', alignItems: 'center', paddingLeft: layout.panelPadX, paddingRight: 6 },
  heading: { flex: 1 },
  close: { width: layout.toolbarCircle, height: layout.toolbarCircle, borderRadius: radius.circle, alignItems: 'center', justifyContent: 'center' },
  message: { paddingHorizontal: layout.panelPadX, paddingBottom: layout.panelGapTight },
});

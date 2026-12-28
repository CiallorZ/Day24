/**
 * 日出日落（docs/04 §5）
 * 详情页模板：返回圆钮 → 大数字（剩余日照）→ 弧线 → 四行事实 → 底部玻璃提醒栏。
 */
import { useMemo, useState } from 'react';
import { Alert, Linking, ScrollView, Share, View } from 'react-native';
import { compassZh, solarPosition } from '@day24/core';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { layout } from '@/design/tokens';
import { useAdaptiveLayout } from '@/design/adaptive';
import { useTheme } from '@/design/theme';
import { Figure, Panel, PanelHead, Row, Stamps, T } from '@/components/primitives';
import { Toolbar, PrimaryButton } from '@/components/chrome';
import { Atmosphere } from '@/components/Atmosphere';
import { SunArc } from '@/components/charts';
import { useScreen } from '@/data/queries';
import { splitDuration, formatDuration, formatLocalClock } from '@/lib/format';
import { progressOfDay, useNow } from '@/lib/now';
import { sunDetail } from '@/lib/sunDetail';
import { useSettings } from '@/data/store';
import { syncSunriseReminder } from '@/data/sunriseNotifications';
import { GlassActionBar, StatusBarVeil } from '@/components/Immersive';

export function SunScreen() {
  const insets = useSafeAreaInsets();
  const { readingWidth: width } = useAdaptiveLayout();
  const { c } = useTheme();
  const router = useRouter();
  const now = useNow();
  const { data, isError, refetch } = useScreen();
  const [reminderBusy, setReminderBusy] = useState(false);
  const place = useSettings((state) => state.place);
  const hour12 = useSettings((state) => state.hour12);
  const reminderEnabled = useSettings((state) => state.sunriseReminderEnabled);
  const setReminderEnabled = useSettings((state) => state.setSunriseReminderEnabled);

  const progress = useMemo(
    () => (data ? progressOfDay(now, data.sun.sunrise, data.sun.sunset, data.place.tz) : 0.5),
    [data, now]
  );

  if (!data) return (
    <View style={{ flex: 1, backgroundColor: c.canvas }}>
      <Atmosphere variant="quiet" />
      <ScrollView
        style={{ flex: 1, marginLeft: insets.left, marginRight: insets.right }}
        contentContainerStyle={{ flexGrow: 1, width, alignSelf: 'center', paddingTop: insets.top, paddingBottom: insets.bottom + 24, gap: 16 }}
      >
        <Toolbar back={() => router.back()} actions={[]} />
        <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: layout.pageMarginHero, gap: layout.panelGap }}>
        <T role="statement" style={{ textAlign: 'center' }}>{isError ? '暂时无法加载日出日落时间' : '正在加载日出日落时间…'}</T>
        {isError && <PrimaryButton label="重新加载" onPress={() => void refetch()} />}
        </View>
      </ScrollView>
      <StatusBarVeil />
    </View>
  );

  const detail = sunDetail(now, data, hour12);
  const parts = splitDuration(detail?.remainMinutes ?? 0);
  const chartW = width - layout.pageMarginList * 2 - layout.panelPadX * 2;
  const polar = data.sun.polar !== 'none';
  const position = solarPosition(now, data.place.lat, data.place.lon);
  const toggleReminder = async () => {
    setReminderBusy(true);
    try {
      const result = await syncSunriseReminder(!reminderEnabled, place, true);
      if (result.status === 'enabled') setReminderEnabled(true);
      else if (result.status === 'disabled') setReminderEnabled(false);
      else if (result.status === 'permission-denied') {
        Alert.alert('未开启通知权限', '请在系统设置中允许廿四时发送日出提醒。', [
          { text: '取消', style: 'cancel' },
          { text: '去设置', onPress: () => void Linking.openSettings() },
        ]);
      } else {
        setReminderEnabled(false);
        Alert.alert('暂时无法安排日出提醒', '极昼、极夜或缺少日出时间时，无法安排提醒。');
      }
    } catch {
      Alert.alert('日出提醒设置失败', '请检查通知权限，稍后重试。');
    } finally {
      setReminderBusy(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <Atmosphere variant={detail?.phase === 'afterSunset' ? 'quiet' : 'warm'} />
      <ScrollView
        style={{ flex: 1, marginLeft: insets.left, marginRight: insets.right }}
        contentContainerStyle={{ width, alignSelf: 'center', paddingTop: insets.top, paddingBottom: layout.panelGap }}
        showsVerticalScrollIndicator={false}
      >
        <Toolbar
          back={() => router.back()}
          actions={[{ icon: 'share', label: '分享', onPress: () => void Share.share({ message: `${data.place.name} · 日出 ${formatLocalClock(data.sun.sunrise, hour12)} · 日落 ${formatLocalClock(data.sun.sunset, hour12)}` }) }]}
        />
        <View style={{ paddingHorizontal: layout.pageMarginHero, marginTop: 22 }}>
          <T role="eyebrow">{polar ? (data.sun.polar === 'midnightSun' ? '极昼' : '极夜') : detail?.eyebrow}</T>
          <View style={{ marginTop: 2 }}>
            {polar ? (
              <T role="statement">{data.sun.polar === 'midnightSun' ? '太阳不会落下' : '太阳不会升起'}</T>
            ) : !detail ? (
              <T role="statement">日照倒计时暂缺</T>
            ) : detail.remainMinutes === 0 ? (
              <T role="statement">不足 1 分钟</T>
            ) : (
              <Figure size="hero" pairs={[{ n: Number(parts.h), u: 'h', animate: true }, { n: Number(parts.m), u: 'm', animate: true }]} />
            )}
          </View>
          <T role="statement" style={{ marginTop: 6 }}>{polar ? '当地今天没有日出日落' : detail?.statement}</T>
          <T role="note" style={{ marginTop: 3 }}>{polar ? `昼长 ${formatDuration(data.sun.dayLengthMinutes)}` : detail?.note}</T>
        </View>

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.heroToPanel }}>
          <Panel variant="hero">
            <PanelHead title="太阳路径" summary={`现在 ${Math.round(position.altitude)}° · ${compassZh(position.azimuth)}`} />
            <SunArc progress={progress} width={chartW} height={140} />
            <Stamps
              items={[
                { label: '日出', value: formatLocalClock(data.sun.sunrise, hour12) },
                { label: '正午', value: formatLocalClock(data.sun.solarNoon, hour12) },
                { label: '日落', value: formatLocalClock(data.sun.sunset, hour12) },
              ]}
            />
          </Panel>
        </View>

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.panelGap }}>
          <Panel variant="list" padded={false}>
            <Row first icon="sun" title={`黄金时刻 ${formatLocalClock(data.sun.goldenHour, hour12)}`} sub="日落前的低角度暖光" />
            <Row icon="sunset" title="蓝调时刻" sub="日落后的暮光" value={formatLocalClock(data.sun.blueHour, hour12)} />
          </Panel>
        </View>
      </ScrollView>
      <StatusBarVeil />

      <GlassActionBar>
        <PrimaryButton
          label={polar && !reminderEnabled ? '这里今天没有日出提醒' : reminderBusy ? '正在设置…' : reminderEnabled ? '关闭日出提醒' : '每天日出提醒我'}
          icon="bell"
          disabled={(polar && !reminderEnabled) || reminderBusy}
          accessibilityRole="togglebutton"
          accessibilityState={{ checked: reminderEnabled, disabled: (polar && !reminderEnabled) || reminderBusy }}
          onPress={() => void toggleReminder()}
        />
        <T role="caption" color={c.ink2} style={{ marginTop: 8, textAlign: 'center' }}>
          {polar
            ? reminderEnabled
              ? '当前没有可安排的日出，点按可关闭提醒。'
              : (data.sun.polar === 'midnightSun' ? '极昼期间没有日出，暂时无法安排提醒。' : '极夜期间没有日出，暂时无法安排提醒。')
            : reminderEnabled ? '已安排未来 14 次日出提醒' : '按当前城市日出时间提醒你，随时可以关闭。'}
        </T>
      </GlassActionBar>
    </View>
  );
}

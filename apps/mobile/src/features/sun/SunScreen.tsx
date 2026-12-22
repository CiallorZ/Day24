/**
 * 日出日落（docs/04 §5）
 * 详情页模板：返回圆钮 → 大数字（剩余日照）→ 弧线 → 四行事实 → sticky 主按钮。
 */
import { useMemo, useState } from 'react';
import { Alert, Linking, ScrollView, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import { compassZh, solarPosition } from '@day24/core';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { layout, radius, space as spacing } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { Figure, Panel, PanelHead, Row, SingleRowPanel, Stamps, T } from '@/components/primitives';
import { PrimaryButton, Toolbar } from '@/components/chrome';
import { Atmosphere } from '@/components/Atmosphere';
import { SunArc } from '@/components/charts';
import { useScreen } from '@/data/queries';
import { splitDuration, formatDateTime, formatDuration } from '@/lib/format';
import { progressOfDay, useNow } from '@/lib/now';
import { sunDetail } from '@/lib/sunDetail';
import { useSettings } from '@/data/store';
import { syncSunriseReminder } from '@/data/sunriseNotifications';
import { upcomingSunrises } from '@/lib/sunriseReminders';

export function SunScreen() {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const { c } = useTheme();
  const router = useRouter();
  const now = useNow();
  const { data } = useScreen();
  const [expanded, setExpanded] = useState(false);
  const [reminderBusy, setReminderBusy] = useState(false);
  const place = useSettings((state) => state.place);
  const hour12 = useSettings((state) => state.hour12);
  const reminderEnabled = useSettings((state) => state.sunriseReminderEnabled);
  const setReminderEnabled = useSettings((state) => state.setSunriseReminderEnabled);

  const progress = useMemo(
    () => (data ? progressOfDay(now, data.sun.sunrise, data.sun.sunset, data.place.tz) : 0.5),
    [data, now]
  );

  if (!data) return <View style={{ flex: 1, backgroundColor: c.canvas }} />;

  const width = Math.min(windowWidth - insets.left - insets.right, layout.contentMaxWidthTablet);
  const horizontalInset = (windowWidth - width) / 2 + layout.pageMarginList;
  const detail = sunDetail(now, data);
  const parts = splitDuration(detail?.remainMinutes ?? 0);
  const chartW = width - layout.pageMarginList * 2 - layout.panelPadX * 2;
  const polar = data.sun.polar !== 'none';
  const position = solarPosition(now, data.place.lat, data.place.lon);
  const nextSunrise = upcomingSunrises(now, place, 1)[0];
  const toggleReminder = async () => {
    setReminderBusy(true);
    try {
      const result = await syncSunriseReminder(!reminderEnabled, place, true);
      if (result.status === 'enabled') setReminderEnabled(true);
      else if (result.status === 'disabled') setReminderEnabled(false);
      else if (result.status === 'permission-denied') {
        Alert.alert('通知权限未开启', '请在系统设置中允许廿四时发送通知，再重新开启日出提醒。', [
          { text: '取消', style: 'cancel' },
          { text: '去设置', onPress: () => void Linking.openSettings() },
        ]);
      } else Alert.alert('当前无法设置日出提醒', '极昼、极夜或暂缺日出数据时不会创建通知。');
    } catch {
      Alert.alert('日出提醒设置失败', '请稍后重试。');
    } finally {
      setReminderBusy(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <Atmosphere variant={detail?.phase === 'afterSunset' ? 'quiet' : 'warm'} />
      <ScrollView
        style={{ marginTop: insets.top }} contentContainerStyle={{ width, alignSelf: 'center', paddingBottom: 180 }}
        showsVerticalScrollIndicator={false}
      >
        <Toolbar back={() => router.back()} actions={[{ icon: 'share', label: '分享', onPress: () => void Share.share({ message: `${data.place.name} · 日出 ${data.sun.sunrise} · 日落 ${data.sun.sunset}` }) }]} />

        <View style={{ paddingHorizontal: layout.pageMarginHero, marginTop: 22 }}>
          <T role="eyebrow">{polar ? (data.sun.polar === 'midnightSun' ? '极昼' : '极夜') : detail?.eyebrow}</T>
          <View style={{ marginTop: 2 }}>
            {polar ? (
              <T role="statement">{data.sun.polar === 'midnightSun' ? '太阳不会落下' : '太阳不会升起'}</T>
            ) : (
              <Figure size="hero" pairs={[{ n: parts.h, u: 'h' }, { n: parts.m, u: 'm' }]} />
            )}
          </View>
          <T role="statement" style={{ marginTop: 6 }}>{polar ? '这一纬度今天没有日出日落' : detail?.statement}</T>
          <T role="note" style={{ marginTop: 3 }}>{polar ? `昼长 ${formatDuration(data.sun.dayLengthMinutes)}` : detail?.note}</T>
        </View>

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.heroToPanel }}>
          <Panel variant="hero">
            <PanelHead title="太阳路径" summary={`现在 ${Math.round(position.altitude)}° · ${compassZh(position.azimuth)}`} />
            <SunArc progress={progress} width={chartW} height={140} />
            <Stamps
              items={[
                { label: '日出', value: data.sun.sunrise },
                { label: '正午', value: data.sun.solarNoon },
                { label: '日落', value: data.sun.sunset },
              ]}
            />
          </Panel>
        </View>

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.panelGap }}>
          <SingleRowPanel icon="sun" title={`黄金时刻 ${data.sun.goldenHour}`} sub="低角度暖光 · 查看天文详情" onPress={() => setExpanded(!expanded)} />
          {expanded ? <Panel variant="list" padded={false} style={{ marginTop: layout.panelGap }}>
            <Row first icon="sunset" title="蓝调时刻" sub="日落后的暮光" value={data.sun.blueHour} />
            <Row icon="clock" title="太阳正午" sub="影子最短的时刻" value={data.sun.solarNoon} />
            <Row icon="chart" title="昼长" sub="日出到日落" value={formatDuration(data.sun.dayLengthMinutes)} />
          </Panel> : null}
        </View>
      </ScrollView>

      {/* sticky 主按钮：全屏唯一的一处 glow 填充 */}
      <View style={[styles.sticky, { left: horizontalInset, right: horizontalInset, paddingBottom: Math.max(insets.bottom, 16) }]} pointerEvents="box-none">
        <PrimaryButton
          label={polar ? '当地暂无日出提醒' : reminderBusy ? '正在设置…' : reminderEnabled ? '关闭日出提醒' : '每天日出提醒我'}
          icon="bell"
          disabled={polar || reminderBusy}
          onPress={() => void toggleReminder()}
        />
        <T role="caption" color={c.ink2} style={{ marginTop: 8, textAlign: 'center' }}>
          {reminderEnabled && nextSunrise ? `最近 ${formatDateTime(nextSunrise.toISOString(), place.tz, hour12)} · 已安排未来 14 次` : '按当前城市日出时间提醒，可随时关闭'}
        </T>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sticky: {
    position: 'absolute',
    bottom: 0,
    paddingTop: spacing['6'],
  },
});

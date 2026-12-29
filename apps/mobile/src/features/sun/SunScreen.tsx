/**
 * 日出日落（docs/04 §5）
 * 详情页模板：返回圆钮 → 大数字（剩余日照）→ 弧线 → 光线时刻 → 底部玻璃提醒栏。
 */
import { useMemo, useState } from 'react';
import { Alert, Linking, ScrollView, Share, View } from 'react-native';
import { compassZh, solarPosition } from '@day24/core';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { FIGURE_MAX_FONT_SCALE } from '@/lib/figureA11y';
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
  const { readingWidth: width, fontScale } = useAdaptiveLayout();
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
  const countdownTitle = detail?.phase === 'beforeSunrise' ? '距今日日出'
    : detail?.phase === 'afterSunset' ? '距明日日出' : detail ? '剩余日照' : '日出日落';
  const parts = splitDuration(detail?.remainMinutes ?? 0);
  const chartW = width - layout.pageMarginList * 2 - layout.panelPadX * 2;
  const polar = data.sun.polar !== 'none';
  const polarLabel = data.sun.polar === 'midnightSun' ? '极昼' : '极夜';
  const compact = width - layout.pageMarginHero * 2 < 320 * Math.min(fontScale, FIGURE_MAX_FONT_SCALE);
  const sunrise = formatLocalClock(data.sun.sunrise, hour12);
  const sunset = formatLocalClock(data.sun.sunset, hour12);
  const noon = formatLocalClock(data.sun.solarNoon, hour12);
  const shareText = polar ? polarLabel + ' · 昼长 ' + formatDuration(data.sun.dayLengthMinutes)
    : '日出 ' + sunrise + ' · 日落 ' + sunset;
  // 太阳算法在没有对应时刻时返回正午，仍保留高纬地区实际存在的暮光。
  const golden = data.sun.goldenHour !== data.sun.solarNoon;
  const blue = data.sun.blueHour !== data.sun.solarNoon;
  const position = solarPosition(now, data.place.lat, data.place.lon);
  const reminderDisabled = reminderBusy || (polar && !reminderEnabled);
  const reminderLabel = reminderBusy ? (reminderEnabled ? '正在关闭…' : '正在开启…')
    : reminderEnabled ? '关闭日出提醒' : polar ? '日出提醒暂不可用' : '每天日出提醒我';
  const reminderNote = polar ? polarLabel + '期间没有日出。'
    : reminderEnabled ? '已开启，按' + place.name + '的日出时间提醒。' : '按当前城市日出时间提醒你，随时可以关闭。';
  const share = async () => {
    try {
      await Share.share({ message: data.place.name + ' · ' + shareText });
    } catch (error) {
      console.warn('分享日照信息失败', error);
      Alert.alert('分享失败', '请稍后重试。');
    }
  };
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
    } catch (error) {
      console.warn('日出提醒设置失败', error);
      Alert.alert(reminderEnabled ? '未能关闭日出提醒' : '未能开启日出提醒', '请稍后重试。');
    } finally {
      setReminderBusy(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <Atmosphere variant={data.sun.polar === 'polarNight' || detail?.phase === 'afterSunset' ? 'quiet' : 'warm'} />
      <ScrollView
        style={{ flex: 1, marginLeft: insets.left, marginRight: insets.right }}
        contentContainerStyle={{ width, alignSelf: 'center', paddingTop: insets.top, paddingBottom: layout.panelGap }}
        showsVerticalScrollIndicator={false}
      >
        <Toolbar
          back={() => router.back()}
          actions={[{ icon: 'share', label: '分享', onPress: () => void share() }]}
        />
        <View style={{ paddingHorizontal: layout.pageMarginHero, marginTop: 22 }}>
          <T role="eyebrow">{polar ? polarLabel : countdownTitle}</T>
          <View style={{ marginTop: 2 }}>
            {polar ? (
              <T role="statement">{data.sun.polar === 'midnightSun' ? '太阳不会落下' : '太阳不会升起'}</T>
            ) : !detail ? (
              <T role="statement">日照倒计时暂缺</T>
            ) : detail.remainMinutes === 0 ? (
              <T role="statement">不足 1 分钟</T>
            ) : (
              <Figure size={compact ? 'panel' : 'hero'} pairs={[{ n: parts.h, u: 'h' }, { n: parts.m, u: 'm' }]} />
            )}
          </View>
          {!polar && detail && <T role="statement" style={{ marginTop: 6 }}>{detail.statement}</T>}
          <T role="note" style={{ marginTop: 6 }}>{!polar && detail ? detail.note : '昼长 ' + formatDuration(data.sun.dayLengthMinutes)}</T>
        </View>

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.heroToPanel }}>
          <Panel variant="hero">
            <PanelHead title="太阳路径" summary={`现在 ${Math.round(position.altitude)}° · ${compassZh(position.azimuth)}`} />
            {polar ? <T role="note" tabularNums>正午 {noon}</T> : (
              <>
                <SunArc progress={progress} width={chartW} height={140} />
                <Stamps items={[
                  { label: '日出', value: sunrise },
                  { label: '正午', value: noon },
                  { label: '日落', value: sunset },
                ]} />
              </>
            )}
          </Panel>
        </View>

        {(golden || blue) && <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.panelGap }}>
          <Panel variant="list" padded={false}>
            {golden && <Row first icon="sun" title="黄金时刻" sub={polar ? '低角度暖光' : '日落前的低角度暖光'} value={formatLocalClock(data.sun.goldenHour, hour12)} />}
            {blue && <Row first={!golden} icon="sunset" title="蓝调时刻" sub={polar ? '暮光' : '日落后的暮光'} value={formatLocalClock(data.sun.blueHour, hour12)} />}
          </Panel>
        </View>}
      </ScrollView>
      <StatusBarVeil />

      <GlassActionBar>
        <PrimaryButton
          label={reminderLabel}
          icon="bell"
          disabled={reminderDisabled}
          accessibilityRole="togglebutton"
          accessibilityState={{ checked: reminderEnabled, disabled: reminderDisabled, busy: reminderBusy }}
          onPress={() => void toggleReminder()}
        />
        <T role="caption" color={c.ink2} style={{ marginTop: 8, textAlign: 'center' }}>
          {reminderNote}
        </T>
      </GlassActionBar>
    </View>
  );
}

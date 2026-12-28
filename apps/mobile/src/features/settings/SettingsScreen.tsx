/**
 * 设置：只放真正影响观感与读数的开关。规范要求「克制」—— 没有主题皮肤、没有字体选择。
 */
import { useCallback, useEffect, useSyncExternalStore, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { layout, motion, radius } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { useAdaptiveLayout } from '@/design/adaptive';
import { AdaptiveColumn, AdaptiveColumns } from '@/components/AdaptiveColumns';
import { Panel, Row, SectionLabel, Segmented, T } from '@/components/primitives';
import { Toolbar } from '@/components/chrome';
import { Atmosphere } from '@/components/Atmosphere';
import { StatusBarVeil } from '@/components/Immersive';
import { watchLocationAccess, type LocationAccess } from '@/data/location';
import { useSettings } from '@/data/store';
import { provider } from '@/data/providers';
import {
  getPushStatusSnapshot,
  remotePushConfigured,
  subscribePushStatus,
  syncRemotePush,
  type PushStatusSnapshot,
  type PushSyncResult,
} from '@/data/pushNotifications';
import { WeatherText, type WeatherCode } from '@day24/contract';
import { Icon, weatherIcon } from '@/design/icons';
import { BottomSafeVeil } from '@/components/Immersive';
import { LiquidGlassSwitch } from '@/components/liquidGlass';

const PREVIEW_WEATHERS: Array<WeatherCode | 'auto'> = ['auto', 'clear', 'clearNight', 'partlyCloudy', 'cloudy', 'overcast', 'fog', 'drizzle', 'rain', 'thunder', 'snow', 'sleet', 'windy', 'haze', 'dust', 'heavyRain', 'heavySnow'];

function WeatherPreviewButton({ weather, selected, onPress }: {
  weather: WeatherCode | 'auto';
  selected: boolean;
  onPress: () => void;
}) {
  const { c } = useTheme();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const label = weather === 'auto' ? '自动' : weather === 'clearNight' ? '晴夜' : WeatherText[weather];
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={`预览${label}`}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={({ pressed }) => [
        {
          width: weather === 'auto' ? '100%' : '22%',
          flexGrow: 1,
          minHeight: layout.controlMinTarget,
          paddingVertical: 10,
          borderRadius: radius.tile,
          borderWidth: 2,
          borderColor: 'transparent',
          alignItems: 'center',
          gap: 5,
          backgroundColor: selected ? c.well : c.glass,
          flexDirection: weather === 'auto' ? 'row' : 'column',
          justifyContent: 'center',
        },
        (pressed || hovered) && { backgroundColor: c.lgHighlight },
        pressed && { opacity: motion.pressOpacity },
        focused && { borderColor: c.tint },
      ]}
    >
      <Icon name={weather === 'auto' ? 'clock' : weatherIcon[weather]} size={22} color={selected ? c.tint : c.ink2} />
      <T role="caption" color={selected ? c.tint : c.ink}>{label}</T>
    </Pressable>
  );
}

function pushStatusNote(status: PushStatusSnapshot): string | null {
  if (status.status === 'syncing') return '正在同步通知设置…';
  if (status.status === 'enabled') return '已开启 · 22:30–07:00 静默，每日最多 4 条';
  if (status.status === 'permission-denied') return '请在系统设置中允许廿四时发送通知。';
  if (status.status === 'unavailable') {
    if (status.reason === 'missing-project-id') return '当前版本暂不支持远程提醒。';
    if (status.reason === 'missing-firebase-config') return '当前版本暂不支持 Android 远程提醒。';
    if (status.reason === 'token-failed') return '无法注册设备，请检查网络后重试。';
    return '当前设备暂不支持远程推送。';
  }
  if (status.status === 'error') {
    return status.reason === 'unsubscribe-failed'
      ? '已在本机关闭，退订会在网络恢复后再同步。'
      : '上次同步没有成功，回到前台时会自动重试。';
  }
  return null;
}

function showPushFailure(result: PushSyncResult): void {
  if (result.status === 'permission-denied') {
    Alert.alert('未开启通知权限', '请在系统设置中允许廿四时发送降雨提醒和天气预警。', [
      { text: '取消', style: 'cancel' },
      { text: '去设置', onPress: () => void Linking.openSettings() },
    ]);
    return;
  }
  if (result.status === 'unavailable' && result.reason === 'missing-project-id') {
    Alert.alert('远程提醒暂不可用', '当前版本暂不支持远程提醒。你仍可在应用内查看预警。');
    return;
  }
  if (result.status === 'unavailable' && result.reason === 'missing-firebase-config') {
    Alert.alert('远程提醒暂不可用', '当前版本暂不支持 Android 远程提醒。你仍可在应用内查看预警。');
    return;
  }
  if (result.status === 'unavailable' && result.reason === 'token-failed') {
    Alert.alert('设备注册失败', '请检查网络连接，或稍后重新开启提醒。');
    return;
  }
  if (result.status === 'unavailable') {
    Alert.alert('当前设备暂不支持远程推送', '你仍可在逐时页查看降水，在通知中心查看预警。');
    return;
  }
  Alert.alert('通知设置同步失败', '本次更改可能尚未生效，请检查网络后重试。');
}

export function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const { contentWidth: width, columns } = useAdaptiveLayout();
  const router = useRouter();
  const { c } = useTheme();
  const s = useSettings();
  const [access, setAccess] = useState<LocationAccess>('unknown');
  useFocusEffect(useCallback(() => watchLocationAccess(setAccess), []));
  const locationStatus = access === 'ready' ? (s.locationOptIn ? '自动定位' : '手动选择 · 已授权')
    : access === 'request' && !s.locationOptIn ? '手动选择'
    : access === 'services' ? '系统定位已关闭'
    : access === 'restricted' ? '位置访问受限'
    : access === 'unknown' ? '定位状态待确认' : '位置未授权';
  const pushStatus = useSyncExternalStore(subscribePushStatus, getPushStatusSnapshot, getPushStatusSnapshot);
  const pushNote = pushStatusNote(pushStatus);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushReady, setPushReady] = useState<boolean | null>(null);
  useEffect(() => {
    let active = true;
    remotePushConfigured().then(ready => {
      if (active) setPushReady(ready);
    }).catch(error => {
      console.warn('无法检查推送通道', error);
      if (active) setPushReady(false);
    });
    return () => { active = false; };
  }, []);
  const showPushControls = pushReady || s.pushRainEnabled || s.pushAlertsEnabled;
  const togglePush = async (kind: 'rain' | 'alerts', enabled: boolean) => {
    if (pushBusy || (enabled && !pushReady)) return;
    const rain = kind === 'rain' ? enabled : s.pushRainEnabled;
    const alerts = kind === 'alerts' ? enabled : s.pushAlertsEnabled;
    const next = { rain, alerts };
    setPushBusy(true);
    try {
      if (!enabled) {
        if (kind === 'rain') s.setPushRainEnabled(false);
        else s.setPushAlertsEnabled(false);
        await syncRemotePush(next, s.place, false);
        return;
      }
      const result = await syncRemotePush(next, s.place, true, { forceTokenRefresh: true });
      if (result.status === 'enabled') {
        s.setPushRainEnabled(rain);
        s.setPushAlertsEnabled(alerts);
      } else {
        showPushFailure(result);
      }
    } finally {
      setPushBusy(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <Atmosphere variant="quiet" />
      <ScrollView
        style={{ flex: 1, marginLeft: insets.left, marginRight: insets.right }}
        contentContainerStyle={{ width, alignSelf: 'center', paddingTop: insets.top, paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
      >
        <Toolbar back={() => router.back()} actions={[]} />
        <View style={{ paddingHorizontal: layout.pageMarginHero, marginTop: 22 }}>
          <T role="largeTitle">设置</T>
        </View>

        <AdaptiveColumns columns={columns}>
          <AdaptiveColumn columns={columns}>
        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: 18 }}>
          <SectionLabel>外观</SectionLabel>
          <Panel style={{ marginTop: 6 }}>
            <Segmented
              items={[
                { key: 'system', label: '跟随系统' },
                { key: 'light', label: '浅色' },
                { key: 'dark', label: '深色' },
              ]}
              value={s.appearance}
              onChange={s.setAppearance}
            />
          </Panel>
        </View>

        {provider.id === 'mock' ? <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.panelGap }}>
            <SectionLabel>天气动效预览</SectionLabel>
            <Panel style={{ marginTop: 6 }}>
              <T role="note" style={{ marginBottom: 12 }}>选择一种本地示例天气，返回今日查看动态场景。</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {PREVIEW_WEATHERS.map((weather) => (
                  <WeatherPreviewButton
                    key={weather}
                    weather={weather}
                    selected={s.mockWeather === weather}
                    onPress={() => { s.setMockWeather(weather); router.navigate('/'); }}
                  />
                ))}
              </View>
            </Panel>
        </View> : null}

        {provider.id === 'mock' ? <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.panelGap }}>
          <SectionLabel>数据状态预览</SectionLabel>
          <Panel style={{ marginTop: 6 }}>
            <Segmented
              items={[{ key: 'fresh', label: '新鲜' }, { key: 'stale', label: '偏旧' }, { key: 'severe', label: '陈旧' }]}
              value={s.mockAgeMinutes > 180 ? 'severe' : s.mockAgeMinutes > 60 ? 'stale' : 'fresh'}
              onChange={(value) => { s.setMockAgeMinutes(value === 'severe' ? 240 : value === 'stale' ? 90 : 0); router.navigate('/'); }}
            />
          </Panel>
        </View> : null}

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.panelGap }}>
          <SectionLabel>单位</SectionLabel>
          <Panel style={{ marginTop: 6 }}>
            <Segmented
              items={[
                { key: 'metric', label: '℃ · km/h' },
                { key: 'imperial', label: '℉ · mph' },
              ]}
              value={s.units}
              onChange={s.setUnits}
            />
          </Panel>
        </View>

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.panelGap }}>
          <SectionLabel>空气质量标准</SectionLabel>
          <Panel style={{ marginTop: 6 }}>
            <Segmented
              items={[
                { key: 'cn', label: '中国标准' },
                { key: 'us', label: '美国 AQI' },
              ]}
              value={s.aqiScale}
              onChange={s.setAqiScale}
            />
          </Panel>
        </View>

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.panelGap }}>
          <SectionLabel>时间格式</SectionLabel>
          <Panel style={{ marginTop: 6 }}>
            <Segmented
              items={[{ key: '24', label: '24 小时制' }, { key: '12', label: '12 小时制' }]}
              value={s.hour12 ? '12' : '24'}
              onChange={value => s.setHour12(value === '12')}
            />
          </Panel>
        </View>

          </AdaptiveColumn>
          <AdaptiveColumn columns={columns}>
        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.panelGap }}>
          <SectionLabel>提醒</SectionLabel>
          <Panel variant="list" padded={false} style={{ marginTop: 6 }}>
            <Row
              first
              icon="bell"
              title="日出提醒"
              value={s.sunriseReminderEnabled ? '已开启' : '未开启'}
              chevron
              onPress={() => router.push('/sun')}
            />
            {!showPushControls && pushReady === false ? (
              <Row icon="info" title="降雨与预警推送暂不可用" sub="逐时页查看降水，首页铃铛查看预警。" />
            ) : null}
          </Panel>
        </View>

        {showPushControls ? <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.panelGap }}>
          <SectionLabel>消息推送</SectionLabel>
          <Panel variant="list" padded={false} style={{ marginTop: 6 }}>
            <View style={styles.switchRow}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T role="rowTitle">降雨提醒</T>
                <T role="note" style={{ marginTop: 2 }}>在降雨开始和结束前提醒</T>
              </View>
              <LiquidGlassSwitch
                value={s.pushRainEnabled}
                disabled={pushBusy || (!pushReady && !s.pushRainEnabled)}
                onValueChange={(value) => void togglePush('rain', value)}
                accessibilityLabel="降雨提醒"
              />
            </View>
            <View style={[styles.switchSeparator, { backgroundColor: c.hairline }]} />
            <View style={styles.switchRow}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T role="rowTitle">天气预警</T>
                <T role="note" style={{ marginTop: 2 }}>收到新预警或预警升级时提醒</T>
              </View>
              <LiquidGlassSwitch
                value={s.pushAlertsEnabled}
                disabled={pushBusy || (!pushReady && !s.pushAlertsEnabled)}
                onValueChange={(value) => void togglePush('alerts', value)}
                accessibilityLabel="天气预警"
              />
            </View>
          </Panel>
          {pushNote ? <T role="note" style={{ marginTop: 8, paddingHorizontal: 4 }}>{pushNote}</T> : null}
        </View> : null}

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.panelGap }}>
          <SectionLabel>位置与隐私</SectionLabel>
          <Panel variant="list" padded={false} style={{ marginTop: 6 }}>
            <Row first icon="pin" title="天气位置" sub={locationStatus + ' · ' + s.place.name} chevron onPress={() => router.push('/permission')} />
            <Row icon="settings" title="隐私政策" chevron onPress={() => router.push('/privacy')} />
          </Panel>
        </View>

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.panelGap }}>
          <SectionLabel>关于</SectionLabel>
          <Panel variant="list" padded={false} style={{ marginTop: 6 }}>
            <Row first icon="info" title="关于廿四时" chevron onPress={() => router.push('/about')} />
            <Row icon="layers" title="数据说明" chevron onPress={() => router.push('/debug')} />
          </Panel>
        </View>
          </AdaptiveColumn>
        </AdaptiveColumns>
      </ScrollView>
      <StatusBarVeil />
      <BottomSafeVeil />
    </View>
  );
}

const styles = StyleSheet.create({
  switchRow: {
    minHeight: layout.rowDouble,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  switchSeparator: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: 18,
  },
});

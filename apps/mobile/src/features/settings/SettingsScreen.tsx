/**
 * 设置：只放真正影响观感与读数的开关。规范要求「克制」—— 没有主题皮肤、没有字体选择。
 */
import { useSyncExternalStore, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Switch, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import Constants from 'expo-constants';
import { layout, radius } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { Panel, Row, SectionLabel, Segmented, T } from '@/components/primitives';
import { Toolbar } from '@/components/chrome';
import { Atmosphere } from '@/components/Atmosphere';
import { useSettings } from '@/data/store';
import { provider } from '@/data/providers';
import {
  getPushStatusSnapshot,
  subscribePushStatus,
  syncRemotePush,
  type PushStatusSnapshot,
  type PushSyncResult,
} from '@/data/pushNotifications';
import { WeatherText, type WeatherCode } from '@day24/contract';
import { Icon, weatherIcon } from '@/design/icons';
import { BottomSafeVeil } from '@/components/Immersive';

const PREVIEW_WEATHERS: Array<WeatherCode | 'auto'> = ['auto', 'clear', 'clearNight', 'partlyCloudy', 'cloudy', 'overcast', 'fog', 'drizzle', 'rain', 'thunder', 'snow', 'sleet', 'windy', 'haze', 'dust', 'heavyRain', 'heavySnow'];

function pushStatusNote(status: PushStatusSnapshot): string {
  if (status.status === 'syncing') return '正在同步通知设置，请稍等片刻。';
  if (status.status === 'enabled') return '已开启 · 22:30–07:00 静默，每日最多 4 条';
  if (status.status === 'permission-denied') return '通知权限还没打开，需要时可以去系统设置里允许廿四时发送通知。';
  if (status.status === 'unavailable') {
    if (status.reason === 'missing-project-id') return '当前安装包尚未配置推送服务，暂时收不到远程提醒。';
    if (status.reason === 'missing-firebase-config') return '当前安装包还没有配置 Android 系统推送服务，暂时收不到远程提醒。';
    if (status.reason === 'token-failed') return '暂时拿不到这台设备的推送凭证，可能是网络不稳或安装包未完成推送配置。';
    return '当前设备暂不支持远程推送。';
  }
  if (status.status === 'error') {
    return status.reason === 'unsubscribe-failed'
      ? '已在本机关闭，退订会在网络恢复后再同步。'
      : '上次同步没有成功，回到前台时会自动重试。';
  }
  return '只在你主动开启后，才会在下雨前和预警变化时提醒你。';
}

function showPushFailure(result: PushSyncResult): void {
  if (result.status === 'permission-denied') {
    Alert.alert('通知还没打开', '去系统设置里允许廿四时发送通知，降雨和预警才能及时找到你。', [
      { text: '取消', style: 'cancel' },
      { text: '去设置', onPress: () => void Linking.openSettings() },
    ]);
    return;
  }
  if (result.status === 'unavailable' && result.reason === 'missing-project-id') {
    Alert.alert('远程推送还没准备好', '当前安装包还没有接入推送服务，暂时收不到远程提醒。等配置完成后，再来开启就好。');
    return;
  }
  if (result.status === 'unavailable' && result.reason === 'missing-firebase-config') {
    Alert.alert('远程推送还没准备好', '当前安装包缺少 Android 系统推送配置，暂时收不到远程提醒。等配置完成后，再来开启就好。');
    return;
  }
  if (result.status === 'unavailable' && result.reason === 'token-failed') {
    Alert.alert('这台设备的推送凭证没取到', '可能是网络不稳，或安装包还没完成推送配置。检查网络后再试一次；也可以稍后回来开启。');
    return;
  }
  if (result.status === 'unavailable') {
    Alert.alert('当前设备暂不支持远程推送', '降雨和预警还会显示在应用内，你可以在设置里查看。');
    return;
  }
  Alert.alert('推送设置这次没同步成功', '检查网络后再试一次就好，已经开启的提醒不会因此丢失。');
}

export function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const router = useRouter();
  const { c, isDark } = useTheme();
  const s = useSettings();
  const pushStatus = useSyncExternalStore(subscribePushStatus, getPushStatusSnapshot, getPushStatusSnapshot);
  const [pushBusy, setPushBusy] = useState(false);
  const version = Constants.expoConfig?.version ?? '—';
  const build = Constants.expoConfig?.android?.versionCode ?? Constants.expoConfig?.ios?.buildNumber;
  const versionLabel = build === undefined ? version : `${version} (${build})`;
  const width = Math.min(windowWidth - insets.left - insets.right, layout.contentMaxWidthTablet);

  const togglePush = async (kind: 'rain' | 'alerts', enabled: boolean) => {
    if (pushBusy) return;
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
        style={{ flex: 1 }}
        contentContainerStyle={{ width, alignSelf: 'center', paddingTop: insets.top, paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
      >
        <Toolbar back={() => router.back()} actions={[]} />

        <View style={{ paddingHorizontal: layout.pageMarginHero, marginTop: 22 }}>
          <T role="largeTitle">设置</T>
          <T role="note" style={{ marginTop: 4 }}>
            按习惯调整读数
          </T>
        </View>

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
                {PREVIEW_WEATHERS.map((weather) => {
                  const selected = s.mockWeather === weather;
                  const label = weather === 'auto' ? '自动' : weather === 'clearNight' ? '晴夜' : WeatherText[weather];
                  return <Pressable key={weather} accessibilityRole="radio" accessibilityLabel={`预览${label}`} accessibilityState={{ checked: selected }} onPress={() => { s.setMockWeather(weather); router.navigate('/'); }} style={({ pressed }) => [{ width: weather === 'auto' ? '100%' : '22%', flexGrow: 1, paddingVertical: 10, borderRadius: radius.tile, alignItems: 'center', gap: 5, backgroundColor: selected ? c.well : c.glass, flexDirection: weather === 'auto' ? 'row' : 'column', justifyContent: 'center' }, pressed && { opacity: 0.7 }]}>
                    <Icon name={weather === 'auto' ? 'clock' : weatherIcon[weather]} size={22} color={selected ? c.tint : c.ink2} />
                    <T role="caption" color={selected ? c.tint : c.ink}>{label}</T>
                  </Pressable>;
                })}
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
          <SectionLabel>读数</SectionLabel>
          <Panel variant="list" padded={false} style={{ marginTop: 6 }}>
            <View style={styles.switchRow}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T role="rowTitle">12 小时制</T>
                <T role="note" style={{ marginTop: 2 }}>关闭则用 24 小时制</T>
              </View>
              <Switch
                value={s.hour12}
                onValueChange={s.setHour12}
                trackColor={{ false: isDark ? c.ink3 : c.ink2, true: c.tint }}
                thumbColor={isDark ? (s.hour12 ? c.canvas : c.markerRing) : c.markerRing}
                ios_backgroundColor={isDark ? c.ink3 : c.ink2}
              />
            </View>
          </Panel>
        </View>

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.panelGap }}>
          <SectionLabel>提醒</SectionLabel>
          <Panel variant="list" padded={false} style={{ marginTop: 6 }}>
            <Row
              first
              icon="bell"
              title="日出提醒"
              sub="每天日出时，轻轻提醒你"
              value={s.sunriseReminderEnabled ? '已开启' : '未开启'}
              chevron
              onPress={() => router.push('/sun')}
            />
          </Panel>
        </View>

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.panelGap }}>
          <SectionLabel>消息推送</SectionLabel>
          <Panel variant="list" padded={false} style={{ marginTop: 6 }}>
            <View style={styles.switchRow}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T role="rowTitle">降雨提醒</T>
                <T role="note" style={{ marginTop: 2 }}>开始下雨前和雨快停时，各提醒一次</T>
              </View>
              <Switch
                value={s.pushRainEnabled}
                disabled={pushBusy}
                onValueChange={(value) => void togglePush('rain', value)}
                accessibilityLabel="降雨提醒"
                trackColor={{ false: isDark ? c.ink3 : c.ink2, true: c.tint }}
                thumbColor={isDark ? (s.pushRainEnabled ? c.canvas : c.markerRing) : c.markerRing}
                ios_backgroundColor={isDark ? c.ink3 : c.ink2}
              />
            </View>
            <View style={[styles.switchSeparator, { backgroundColor: c.hairline }]} />
            <View style={styles.switchRow}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T role="rowTitle">天气预警</T>
                <T role="note" style={{ marginTop: 2 }}>官方发布或升级预警时提醒，红色预警不静默</T>
              </View>
              <Switch
                value={s.pushAlertsEnabled}
                disabled={pushBusy}
                onValueChange={(value) => void togglePush('alerts', value)}
                accessibilityLabel="天气预警"
                trackColor={{ false: isDark ? c.ink3 : c.ink2, true: c.tint }}
                thumbColor={isDark ? (s.pushAlertsEnabled ? c.canvas : c.markerRing) : c.markerRing}
                ios_backgroundColor={isDark ? c.ink3 : c.ink2}
              />
            </View>
          </Panel>
          <T role="note" style={{ marginTop: 8, paddingHorizontal: 4 }}>
            {pushStatusNote(pushStatus)}
          </T>
        </View>

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.panelGap }}>
          <SectionLabel>位置与隐私</SectionLabel>
          <Panel variant="list" padded={false} style={{ marginTop: 6 }}>
            <Row first icon="pin" title="使用我的位置" sub="需要时才会询问，拒绝也能手动选城市" chevron onPress={() => router.push('/permission')} />
            <Row icon="settings" title="隐私政策" chevron onPress={() => router.push('/privacy')} />
          </Panel>
        </View>

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.panelGap }}>
          <SectionLabel>数据来源</SectionLabel>
          <Panel style={{ marginTop: 6 }}>
            <T role="note">彩云天气提供本地实况、生活指数与分钟降水。和风天气在配置后提供实况、预报、空气和预警。Open-Meteo、MET Norway、CAMS 与美国地区的 NOAA NWS 作为补充来源参与融合。缺测会标明，预警正文保持原样。</T>
          </Panel>
        </View>

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.panelGap }}>
          <SectionLabel>关于</SectionLabel>
          <Panel variant="list" padded={false} style={{ marginTop: 6 }}>
            <Row first icon="layers" title="关于廿四时" chevron onPress={() => router.push('/about')} />
            <Row icon="layers" title="开源许可" chevron onPress={() => router.push('/licenses')} />
            <Row icon="layers" title="服务条款" chevron onPress={() => router.push('/terms')} />
            <Row icon="settings" title="数据状态" sub="更新时间、来源与融合结果" chevron onPress={() => router.push('/debug')} />
          </Panel>
          <T role="note" style={{ marginTop: 10, textAlign: 'center' }}>版本 {versionLabel}</T>
          <T role="note" style={{ marginTop: 10, textAlign: 'center' }}>
            天气预报，不必热闹。
          </T>
        </View>
      </ScrollView>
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

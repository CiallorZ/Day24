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
import { Sheet, Toolbar } from '@/components/chrome';
import { Atmosphere } from '@/components/Atmosphere';
import { BottomSafeVeil, StatusBarVeil } from '@/components/Immersive';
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
import { PUSH_POLICY, WeatherText, type WeatherCode } from '@day24/contract';
import { Icon, weatherIcon } from '@/design/icons';
import { LiquidGlassSwitch } from '@/components/liquidGlass';

const PREVIEW_WEATHERS: Array<WeatherCode | 'auto'> = ['auto', 'clear', 'clearNight', 'partlyCloudy', 'cloudy', 'overcast', 'fog', 'drizzle', 'rain', 'thunder', 'snow', 'sleet', 'windy', 'haze', 'dust', 'heavyRain', 'heavySnow'];

function weatherLabel(weather: WeatherCode | 'auto') {
  return weather === 'auto' ? '自动' : weather === 'clearNight' ? '晴夜' : WeatherText[weather];
}

function WeatherPreviewButton({ weather, selected, onPress }: {
  weather: WeatherCode | 'auto';
  selected: boolean;
  onPress: () => void;
}) {
  const { c } = useTheme();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const label = weatherLabel(weather);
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
  if (status.status === 'enabled') return `远程提醒每日最多 ${PUSH_POLICY.dailyBudget} 条。当地时间 ${PUSH_POLICY.quietStart}–${PUSH_POLICY.quietEnd} 仅发送红色预警。`;
  if (status.status === 'permission-denied') return '请在系统设置中允许廿四时发送通知。';
  if (status.status === 'unavailable') {
    if (status.reason === 'missing-project-id') return '当前版本暂不支持远程提醒。';
    if (status.reason === 'missing-firebase-config') return '当前版本暂不支持 Android 远程提醒。';
    if (status.reason === 'token-failed') return '无法注册设备，请检查网络后重试。';
    return '当前设备暂不支持远程推送。';
  }
  if (status.status === 'error') {
    return status.reason === 'unsubscribe-failed'
      ? '本机已关闭提醒，退订尚未成功。下次打开应用时会重试。'
      : '提醒设置未同步，请检查网络后重试。';
  }
  return null;
}

function showPushFailure(result: PushSyncResult): void {
  if (result.status === 'permission-denied') {
    Alert.alert('未开启通知权限', '请在系统设置中允许廿四时发送通知，再返回这里开启提醒。', [
      { text: '取消', style: 'cancel' },
      { text: '打开设置', onPress: async () => {
        try {
          await Linking.openSettings();
        } catch (error) {
          console.warn('无法打开通知设置', error);
          Alert.alert('无法打开设置', '请在手机设置中找到廿四时，允许发送通知。');
        }
      } },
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
  const locationStatus = !s.locationOptIn ? '手动选择'
    : access === 'ready' ? '自动定位'
    : access === 'services' ? '系统定位已关闭'
    : access === 'restricted' ? '位置访问受限'
    : access === 'unknown' ? '定位状态待确认' : '位置未授权';
  const pushStatus = useSyncExternalStore(subscribePushStatus, getPushStatusSnapshot, getPushStatusSnapshot);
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
  // 通道未配置时只允许关闭已有订阅，临时注册失败仍可重试。
  const canEnablePush = pushReady && !(pushStatus.status === 'unavailable' && pushStatus.reason !== 'token-failed');
  const reminders = [
    { kind: 'rain', title: '降雨提醒', enabled: s.pushRainEnabled },
    { kind: 'alerts', title: '天气预警', enabled: s.pushAlertsEnabled },
  ] as const;
  const pushNote = pushStatus.status === 'error' && pushStatus.reason === 'unsubscribe-failed'
    ? pushStatusNote(pushStatus)
    : !canEnablePush
      ? reminders.some(item => item.enabled) && pushReady !== null ? '远程提醒暂不可用，仍可关闭已保存的提醒。' : null
      : pushStatusNote(pushStatus);
  const togglePush = async (kind: 'rain' | 'alerts', enabled: boolean) => {
    if (pushBusy || (enabled && !canEnablePush)) return;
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

  function preference<K extends string>(title: string, value: K, labels: Record<K, string>, onChange: (key: K) => void) {
    return {
      title,
      value: labels[value],
      render: () => (
        <Segmented
          items={(Object.keys(labels) as K[]).map(key => ({ key, label: labels[key] }))}
          value={value}
          onChange={key => { close(); onChange(key); }}
        />
      ),
    };
  }

  const preferences = {
    appearance: preference('外观', s.appearance, { system: '跟随系统', light: '浅色', dark: '深色' }, s.setAppearance),
    units: preference('单位', s.units, { metric: '℃ · km/h', imperial: '℉ · mph' }, s.setUnits),
    air: preference('空气质量标准', s.aqiScale, { cn: '中国标准', us: '美国 AQI' }, s.setAqiScale),
    time: preference('时间格式', s.hour12 ? '12' : '24', { '24': '24 小时制', '12': '12 小时制' }, key => s.setHour12(key === '12')),
    age: preference('数据状态预览', s.mockAgeMinutes > 180 ? 'severe' : s.mockAgeMinutes > 60 ? 'stale' : 'fresh',
      { fresh: '新鲜', stale: '偏旧', severe: '陈旧' }, key => {
        s.setMockAgeMinutes(key === 'severe' ? 240 : key === 'stale' ? 90 : 0);
        router.navigate('/');
      }),
    weather: {
      title: '天气动效预览',
      value: weatherLabel(s.mockWeather),
      render: () => (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {PREVIEW_WEATHERS.map(weather => (
            <WeatherPreviewButton key={weather} weather={weather} selected={s.mockWeather === weather}
              onPress={() => { close(); s.setMockWeather(weather); router.navigate('/'); }} />
          ))}
        </View>
      ),
    },
  };
  type Preference = keyof typeof preferences;
  // 退出动画结束前保留当前选项，避免弹层收起时内容跳变。
  const [selection, setSelection] = useState<{ key: Preference; visible: boolean } | null>(null);
  const active = selection && preferences[selection.key];
  const close = () => setSelection(current => current && { ...current, visible: false });
  const row = (key: Preference) => ({
    title: preferences[key].title, value: preferences[key].value, chevron: true,
    onPress: () => setSelection({ key, visible: true }),
  });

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

        <AdaptiveColumns columns={columns} style={{ marginTop: 18, paddingHorizontal: layout.pageMarginList }}>
          <AdaptiveColumn columns={columns}>
            <View>
              <SectionLabel>显示偏好</SectionLabel>
              <Panel variant="list" padded={false} style={{ marginTop: 6 }}>
                <Row first icon="sun" {...row('appearance')} />
                <Row icon="thermometer" {...row('units')} />
                <Row icon="air" {...row('air')} />
                <Row icon="clock" {...row('time')} />
              </Panel>
            </View>
            {provider.id === 'mock' ? (
              <Panel variant="list" padded={false}>
                <Row first icon="cloud-sun" {...row('weather')} />
                <Row icon="chart" {...row('age')} />
              </Panel>
            ) : null}
          </AdaptiveColumn>
          <AdaptiveColumn columns={columns}>
            <View>
              <SectionLabel>提醒</SectionLabel>
              <Panel variant="list" padded={false} style={{ marginTop: 6 }}>
                <Row first icon="bell" title="日出提醒" value={s.sunriseReminderEnabled ? '已开启' : '未开启'}
                  chevron onPress={() => router.push('/sun')} />
                {reminders.map(({ kind, title, enabled }) => canEnablePush || enabled ? (
                  <View key={kind}>
                    <View style={[styles.switchSeparator, { backgroundColor: c.hairline }]} />
                    <View style={styles.switchRow}>
                      <T role="rowTitle" style={{ flex: 1 }}>{title}</T>
                      <LiquidGlassSwitch value={enabled} disabled={pushBusy} accessibilityLabel={title}
                        onValueChange={value => void togglePush(kind, value)} />
                    </View>
                  </View>
                ) : null)}
              </Panel>
              {pushNote ? <T role="note" style={{ marginTop: 8, paddingHorizontal: 4 }}>{pushNote}</T> : null}
            </View>
            <View>
              <SectionLabel>位置与隐私</SectionLabel>
              <Panel variant="list" padded={false} style={{ marginTop: 6 }}>
                <Row first icon="pin" title="天气位置" sub={s.place.id ? locationStatus + ' · ' + s.place.name : '尚未选择城市'} chevron onPress={() => router.push('/permission')} />
                <Row icon="settings" title="隐私政策" chevron onPress={() => router.push('/privacy')} />
              </Panel>
            </View>
            <Panel variant="list" padded={false}>
              <Row first icon="info" title="关于廿四时" chevron onPress={() => router.push('/about')} />
              <Row icon="layers" title="数据说明" chevron onPress={() => router.push('/debug')} />
            </Panel>
          </AdaptiveColumn>
        </AdaptiveColumns>
      </ScrollView>
      <StatusBarVeil />
      <BottomSafeVeil />
      {active && selection ? (
        <Sheet visible={selection.visible} title={active.title} onClose={close}>
          <View style={{ paddingHorizontal: layout.panelPadX }}>{active.render()}</View>
        </Sheet>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  switchRow: {
    minHeight: layout.rowSingle,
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

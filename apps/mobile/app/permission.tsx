import { useCallback, useRef, useState } from 'react';
import { Linking, Platform, ScrollView, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { layout } from '@/design/tokens';
import { useAdaptiveLayout } from '@/design/adaptive';
import { Atmosphere } from '@/components/Atmosphere';
import { GlassActionBar, StatusBarVeil } from '@/components/Immersive';
import { Toolbar, PrimaryButton } from '@/components/chrome';
import { T, TextButton } from '@/components/primitives';
import { useSettings } from '@/data/store';
import { locateCurrentPlace, readLocationAccess, watchLocationAccess, type LocationAccess } from '@/data/location';

export default function PermissionPage() {
  const insets = useSafeAreaInsets();
  const { readingWidth: width } = useAdaptiveLayout();
  const router = useRouter();
  const { locationOptIn, setLocationOptIn, setLocatedPlace } = useSettings();
  const [access, setAccess] = useState<LocationAccess>('unknown');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const request = useRef(0);
  const running = useRef(false);
  // 离开定位页后，旧的系统定位结果不能覆盖用户刚选的城市。
  useFocusEffect(useCallback(() => {
    running.current = false;
    setBusy(false);
    const stop = watchLocationAccess(next => {
      setAccess(next);
      setMessage('');
    });
    return () => { request.current++; stop(); };
  }, []));

  const appSettings = access === 'settings' || access === 'restricted';
  const serviceSettings = access === 'services' && Platform.OS === 'android';
  const canAct = access !== 'services' || serviceSettings;
  const label = appSettings ? '打开应用设置' : serviceSettings ? '打开定位设置'
    : access === 'ready' ? (locationOptIn ? '更新当前位置' : '使用当前位置') : '允许并定位';
  const hint = appSettings ? '请在应用设置中允许使用期间访问位置。只需大致位置。'
    : access === 'services' ? '手机的定位服务已关闭，请在系统设置中开启定位服务后重试。'
    : access === 'ready' && locationOptIn ? '自动定位已开启。' : '';

  const locate = async () => {
    if (running.current || !canAct) return;
    const id = ++request.current;
    running.current = true;
    setBusy(true);
    setMessage('');
    try {
      if (serviceSettings) {
        await Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS');
        return;
      }
      if (appSettings) {
        await Linking.openSettings();
        return;
      }
      const place = await locateCurrentPlace(true, undefined, () => request.current === id);
      if (id !== request.current) return;
      if (!setLocatedPlace(place)) {
        setMessage('常用城市已满（12 个）。请在城市页点“编辑”，移除一个后再定位。');
        return;
      }
      router.dismissTo('/');
    } catch (error) {
      if (id !== request.current) return;
      if (appSettings || serviceSettings) {
        console.warn('无法打开定位设置', error);
        setMessage(serviceSettings ? '无法打开设置，请在手机设置中开启定位服务。' : '无法打开设置，请在手机设置中为廿四时允许位置访问。');
        return;
      }
      console.warn('获取当前位置失败', error instanceof Error ? error.name : '未知错误');
      try {
        const next = await readLocationAccess();
        if (id !== request.current) return;
        setAccess(next);
        if (next === 'services' || next === 'settings' || next === 'restricted') return;
        if (next === 'request') {
          setMessage('尚未允许定位。可以重新授权，也可以手动选择城市。');
          return;
        }
      } catch (statusError) {
        console.warn('定位失败后无法复查授权', statusError);
      }
      if (id === request.current) setMessage('未能获取当前位置，请稍后重试或手动选择城市。');
    } finally {
      if (id === request.current) {
        running.current = false;
        setBusy(false);
      }
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <Atmosphere variant="quiet" />
      <ScrollView
        style={{ flex: 1, marginLeft: insets.left, marginRight: insets.right }}
        contentContainerStyle={{ width, alignSelf: 'center', paddingTop: insets.top, paddingBottom: layout.panelGap }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Toolbar back={() => router.back()} actions={[]} />
        <View style={{ paddingHorizontal: layout.pageMarginHero, marginTop: 22 }}>
          <T role="largeTitle">天气位置</T>
          <T role="rowTitle" style={{ marginTop: 24 }}>仅在使用时定位</T>
          <T role="note" style={{ marginTop: 8 }}>
            使用当前位置后，每次启动应用时会尝试更新位置。查询天气时，坐标取整到约 1 公里。手动选城市无需授权。
          </T>
          {message || hint ? (
            <View accessibilityLiveRegion="polite" style={{ marginTop: 16 }}>
              <T role="note">{message || hint}</T>
            </View>
          ) : null}
        </View>
      </ScrollView>
      <StatusBarVeil />
      <GlassActionBar>
        {canAct ? <PrimaryButton disabled={busy} label={busy ? (appSettings || serviceSettings ? '正在打开设置…' : '正在获取位置…') : label} icon="pin" onPress={() => void locate()} /> : null}
        {locationOptIn ? (
          <TextButton label="停止自动定位，保留当前城市" onPress={() => {
            request.current++;
            setLocationOptIn(false);
            router.back();
          }} />
        ) : (
          <TextButton label="手动选择城市" onPress={() => { request.current++; router.dismissTo('/cities'); }} />
        )}
      </GlassActionBar>
    </View>
  );
}

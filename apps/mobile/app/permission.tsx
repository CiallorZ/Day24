import { useCallback, useRef, useState } from 'react';
import { Linking, Platform, ScrollView, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { layout } from '@/design/tokens';
import { useAdaptiveLayout } from '@/design/adaptive';
import { Atmosphere } from '@/components/Atmosphere';
import { StatusBarVeil } from '@/components/Immersive';
import { Toolbar, PrimaryButton } from '@/components/chrome';
import { Panel, T, TextButton } from '@/components/primitives';
import { useSettings } from '@/data/store';
import { locateCurrentPlace, readLocationAccess, watchLocationAccess, type LocationAccess } from '@/data/location';
import { GlassActionBar } from '@/components/Immersive';

export default function PermissionPage() {
  const insets = useSafeAreaInsets();
  const { readingWidth: width } = useAdaptiveLayout();
  const router = useRouter();
  const setLocatedPlace = useSettings((state) => state.setLocatedPlace);
  const [access, setAccess] = useState<LocationAccess>('unknown');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const { locationOptIn, setLocationOptIn } = useSettings();
  const request = useRef(0);
  // 离开定位页后，旧的系统定位结果不能覆盖用户刚选的城市。
  useFocusEffect(useCallback(() => {
    setBusy(false);
    const stop = watchLocationAccess(next => {
      setAccess(next);
      setMessage('');
    });
    return () => { request.current++; stop(); };
  }, []));

  const appSettings = access === 'settings' || access === 'restricted';
  const serviceSettings = access === 'services' && Platform.OS === 'android';
  const label = appSettings ? '打开应用设置' : serviceSettings ? '打开定位设置'
    : access === 'ready' ? (locationOptIn ? '更新当前位置' : '使用当前位置') : '允许并定位';
  const hint = appSettings ? '请在应用权限里允许廿四时在使用期间访问粗略位置。'
    : access === 'services' ? '手机的定位服务已关闭，请在系统设置中开启定位服务后重试。'
    : access === 'ready' ? '已获位置权限。' : '';

  const locate = async () => {
    if (appSettings || serviceSettings) {
      try {
        if (serviceSettings) await Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS');
        else await Linking.openSettings();
      } catch (error) {
        console.warn('无法打开定位设置', error);
        setMessage('无法打开设置，请在手机设置中手动开启。');
      }
      return;
    }
    const id = ++request.current;
    setBusy(true);
    setMessage('');
    try {
      const place = await locateCurrentPlace(true, undefined, () => request.current === id);
      if (id !== request.current) return;
      if (!setLocatedPlace(place)) {
        setMessage('已保存 12 个城市。请先移除一个，再添加当前位置。');
        return;
      }
      router.dismissTo('/');
    } catch (error) {
      if (id !== request.current) return;
      try {
        const next = await readLocationAccess();
        if (id !== request.current) return;
        setAccess(next);
      } catch (statusError) {
        console.warn('定位失败后无法复查授权', statusError);
      }
      if (id !== request.current) return;
      setMessage(error instanceof Error ? error.message : '无法获取当前位置，请重试或手动选择城市。');
    } finally {
      if (id === request.current) setBusy(false);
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
          <T role="largeTitle">使用我的位置</T>
          <T role="note" style={{ marginTop: 8 }}>开启后，进入应用时会更新当前位置。查询天气时，坐标会取整到约 1 公里。</T>
          <Panel style={{ marginTop: 24 }}>
            <T role="panelTitle">不会在后台定位</T>
            <T role="note" style={{ marginTop: 8 }}>不授予定位权限，也可以手动搜索和切换城市。</T>
          </Panel>
          {message || hint ? <T role="note" style={{ marginTop: 16 }}>{message || hint}</T> : null}
        </View>
      </ScrollView>
      <StatusBarVeil />
      <GlassActionBar>
        <PrimaryButton disabled={busy} label={busy ? '正在获取位置…' : label} icon="pin" onPress={() => void locate()} />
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

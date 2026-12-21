import { useState } from 'react';
import { Pressable, View } from 'react-native';
import * as Location from 'expo-location';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { layout } from '@/design/tokens';
import { Atmosphere } from '@/components/Atmosphere';
import { PrimaryButton, Toolbar } from '@/components/chrome';
import { Panel, T } from '@/components/primitives';
import { useSettings } from '@/data/store';

export default function PermissionPage() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const addPlace = useSettings((state) => state.addPlace);
  const setLocationOptIn = useSettings((state) => state.setLocationOptIn);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const locate = async () => {
    setBusy(true);
    setMessage('');
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        setMessage('没定位也能用，手动选个城市。');
        return;
      }
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const lat = Math.round(position.coords.latitude * 100) / 100;
      const lon = Math.round(position.coords.longitude * 100) / 100;
      const [address] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lon }).catch(() => []);
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (!addPlace({ id: `${lat.toFixed(2)},${lon.toFixed(2)}`, name: address?.city ?? address?.district ?? '当前位置', admin: address?.region ?? undefined, lat, lon, tz: zone })) {
        setMessage('最多 12 个城市，先删一个。');
        return;
      }
      setLocationOptIn(true);
      router.replace('/');
    } catch {
      setMessage('暂时没拿到位置，你可以手动选择城市。');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <Atmosphere variant="quiet" />
      <View style={{ flex: 1, paddingTop: insets.top }}>
        <Toolbar back={() => router.back()} actions={[]} />
        <View style={{ paddingHorizontal: layout.pageMarginHero, marginTop: 22 }}>
          <T role="largeTitle">用我的位置</T>
          <T role="note" style={{ marginTop: 8 }}>只用来获取附近天气，不用来跟踪你。位置会取整到约 1 公里的网格。</T>
          <Panel style={{ marginTop: 24 }}>
            <T role="panelTitle">只在需要时申请</T>
            <T role="note" style={{ marginTop: 8 }}>不申请后台定位。拒绝后仍可搜索和切换城市，天气阅读功能保持完整。</T>
          </Panel>
          {message ? <T role="note" style={{ marginTop: 16 }}>{message}</T> : null}
        </View>
        <View style={{ flex: 1 }} />
        <View style={{ paddingHorizontal: layout.pageMarginHero, paddingBottom: insets.bottom + 20, gap: 12 }}>
          <PrimaryButton label={busy ? '正在获取位置' : '允许并定位'} icon="pin" onPress={() => { if (!busy) void locate(); }} />
          <Pressable accessibilityRole="button" onPress={() => router.replace('/cities')} style={{ minHeight: layout.primaryButtonHeight, alignItems: 'center', justifyContent: 'center' }}>
            <T role="button">手动选择城市</T>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

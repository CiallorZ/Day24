import { useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { layout } from '@/design/tokens';
import { Atmosphere } from '@/components/Atmosphere';
import { PrimaryButton, Toolbar } from '@/components/chrome';
import { Panel, T } from '@/components/primitives';
import { useSettings } from '@/data/store';
import { locateCurrentPlace } from '@/data/location';
import { GlassActionBar, StatusBarVeil } from '@/components/Immersive';

export default function PermissionPage() {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const router = useRouter();
  const addPlace = useSettings((state) => state.addPlace);
  const setLocationOptIn = useSettings((state) => state.setLocationOptIn);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const width = Math.min(windowWidth - insets.left - insets.right, layout.contentMaxWidthTablet);

  const locate = async () => {
    setBusy(true);
    setMessage('');
    try {
      const place = await locateCurrentPlace(true);
      if (!addPlace(place)) {
        setMessage('常用城市已经有 12 个了。先移除一个不常看的，再来添加当前位置吧。');
        return;
      }
      setLocationOptIn(true);
      router.replace('/');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '这次没拿到位置，别着急，手动选择城市也能看到完整天气。');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <Atmosphere variant="quiet" />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ width, alignSelf: 'center', paddingTop: insets.top, paddingBottom: layout.panelGap }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Toolbar back={() => router.back()} actions={[]} />
        <View style={{ paddingHorizontal: layout.pageMarginHero, marginTop: 22 }}>
          <T role="largeTitle">用我的位置</T>
          <T role="note" style={{ marginTop: 8 }}>位置只用来找附近的天气，不会跟着你走。查询前会把坐标取整到约 1 公里，够用，也更安心。</T>
          <Panel style={{ marginTop: 24 }}>
            <T role="panelTitle">只在需要时申请</T>
            <T role="note" style={{ marginTop: 8 }}>不会在后台定位。拒绝也没关系，你仍然可以搜索和切换城市，天气一样完整。</T>
          </Panel>
          {message ? <T role="note" style={{ marginTop: 16 }}>{message}</T> : null}
        </View>
      </ScrollView>
      <StatusBarVeil />
      <GlassActionBar>
        <PrimaryButton label={busy ? '正在获取位置' : '允许并定位'} icon="pin" onPress={() => { if (!busy) void locate(); }} />
        <Pressable accessibilityRole="button" onPress={() => router.replace('/cities')} style={{ minHeight: layout.controlMinTarget, alignItems: 'center', justifyContent: 'center' }}>
          <T role="button">手动选择城市</T>
        </Pressable>
      </GlassActionBar>
    </View>
  );
}

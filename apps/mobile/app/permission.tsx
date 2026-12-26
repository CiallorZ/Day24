import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { layout } from '@/design/tokens';
import { useAdaptiveLayout } from '@/design/adaptive';
import { Atmosphere } from '@/components/Atmosphere';
import { StatusBarVeil } from '@/components/Immersive';
import { FloatingToolbar, PrimaryButton, toolbarContentTop } from '@/components/chrome';
import { Panel, T, TextButton } from '@/components/primitives';
import { useSettings } from '@/data/store';
import { locateCurrentPlace } from '@/data/location';
import { GlassActionBar } from '@/components/Immersive';

export default function PermissionPage() {
  const insets = useSafeAreaInsets();
  const { readingWidth: width } = useAdaptiveLayout();
  const router = useRouter();
  const setLocatedPlace = useSettings((state) => state.setLocatedPlace);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const locate = async () => {
    setBusy(true);
    setMessage('');
    try {
      const place = await locateCurrentPlace(true);
      if (!setLocatedPlace(place)) {
        setMessage('已保存 12 个城市。请先移除一个，再添加当前位置。');
        return;
      }
      router.replace('/');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '无法获取当前位置，请重试或手动选择城市。');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <Atmosphere variant="quiet" />
      <ScrollView
        style={{ flex: 1, marginLeft: insets.left, marginRight: insets.right }}
        contentContainerStyle={{ width, alignSelf: 'center', paddingTop: toolbarContentTop(insets.top), paddingBottom: layout.panelGap }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ paddingHorizontal: layout.pageMarginHero, marginTop: 22 }}>
          <T role="largeTitle">使用我的位置</T>
          <T role="note" style={{ marginTop: 8 }}>查询附近天气时，坐标会取整到约 1 公里。</T>
          <Panel style={{ marginTop: 24 }}>
            <T role="panelTitle">不会在后台定位</T>
            <T role="note" style={{ marginTop: 8 }}>不授予定位权限，也可以手动搜索和切换城市。</T>
          </Panel>
          {message ? <T role="note" style={{ marginTop: 16 }}>{message}</T> : null}
        </View>
      </ScrollView>
      <StatusBarVeil />
      <FloatingToolbar width={width} back={() => router.back()} actions={[]} respectHorizontalInsets />
      <GlassActionBar>
        <PrimaryButton label={busy ? '正在获取位置' : '允许并定位'} icon="pin" onPress={() => { if (!busy) void locate(); }} />
        <TextButton label="手动选择城市" onPress={() => router.replace('/cities')} />
      </GlassActionBar>
    </View>
  );
}

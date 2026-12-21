/**
 * 设置：只放真正影响观感与读数的开关。规范要求「克制」—— 没有主题皮肤、没有字体选择。
 */
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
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
import { WeatherText, type WeatherCode } from '@day24/contract';
import { Icon, weatherIcon } from '@/design/icons';

const PREVIEW_WEATHERS: Array<WeatherCode | 'auto'> = ['auto', 'clear', 'clearNight', 'partlyCloudy', 'cloudy', 'overcast', 'fog', 'drizzle', 'rain', 'thunder', 'snow', 'sleet', 'windy'];

export function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { c } = useTheme();
  const s = useSettings();

  return (
    <View style={{ flex: 1 }}>
      <Atmosphere variant="quiet" />
      <ScrollView contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom + 40 }}>
        <Toolbar back={() => router.back()} actions={[]} />

        <View style={{ paddingHorizontal: layout.pageMarginHero, marginTop: 22 }}>
          <T role="largeTitle">设置</T>
          <T role="note" style={{ marginTop: 4 }}>
            读数与观感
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
            <Row
              first
              icon="clock"
              title="12 小时制"
              sub="关闭则用 24 小时制"
              value={s.hour12 ? '开' : '关'}
            />
            <View style={styles.switchRow}>
              <Switch
                value={s.hour12}
                onValueChange={s.setHour12}
                trackColor={{ false: c.well, true: c.tint }}
                thumbColor={c.canvas}
              />
            </View>
          </Panel>
        </View>

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.panelGap }}>
          <SectionLabel>关于</SectionLabel>
          <Panel variant="list" padded={false} style={{ marginTop: 6 }}>
            <Row first icon="layers" title="版本" value={Constants.expoConfig?.version ?? '0.1.0'} />
            <Row icon="air" title="数据来源" sub="和风天气 · 经自建 BFF 聚合" value="" />
            <Row icon="settings" title="隐私" sub="坐标只用于取天气，不落库、不上报" value="" />
          </Panel>
          <T role="note" style={{ marginTop: 10, textAlign: 'center' }}>
            廿四时 Day24 · 每一次都只问一次天气
          </T>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  switchRow: { position: 'absolute', right: 18, top: 0, height: layout.rowSingle, justifyContent: 'center' },
});

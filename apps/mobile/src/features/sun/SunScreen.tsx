/**
 * 日出日落（docs/04 §5）
 * 详情页模板：返回圆钮 → 大数字（剩余日照）→ 弧线 → 四行事实 → sticky 主按钮。
 */
import { useMemo, useState } from 'react';
import { ScrollView, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import { compassZh, solarPosition } from '@day24/core';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { layout, radius, space as spacing } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { Figure, Panel, PanelHead, Row, SingleRowPanel, Stamps, T } from '@/components/primitives';
import { PrimaryButton, Toolbar } from '@/components/chrome';
import { Atmosphere } from '@/components/Atmosphere';
import { SunArc } from '@/components/charts';
import { useScreen } from '@/data/queries';
import { splitDuration, formatDuration } from '@/lib/format';
import { progressOfDay, useNow } from '@/lib/now';

export function SunScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { c } = useTheme();
  const router = useRouter();
  const now = useNow();
  const { data } = useScreen();
  const [expanded, setExpanded] = useState(false);

  const progress = useMemo(
    () => (data ? progressOfDay(now, data.sun.sunrise, data.sun.sunset, data.place.tz) : 0.5),
    [data, now]
  );

  if (!data) return <View style={{ flex: 1, backgroundColor: c.canvas }} />;

  const remainMinutes = Math.round((1 - progress) * data.sun.dayLengthMinutes);
  const parts = splitDuration(remainMinutes);
  const chartW = width - layout.pageMarginList * 2 - layout.panelPadX * 2;
  const polar = data.sun.polar !== 'none';
  const position = solarPosition(now, data.place.lat, data.place.lon);

  return (
    <View style={{ flex: 1 }}>
      <Atmosphere variant="warm" />
      <ScrollView
        style={{ marginTop: insets.top }} contentContainerStyle={{ paddingBottom: 140 }}
        showsVerticalScrollIndicator={false}
      >
        <Toolbar back={() => router.back()} actions={[{ icon: 'share', label: '分享', onPress: () => void Share.share({ message: `${data.place.name} · 日出 ${data.sun.sunrise} · 日落 ${data.sun.sunset}` }) }]} />

        <View style={{ paddingHorizontal: layout.pageMarginHero, marginTop: 22 }}>
          <T role="eyebrow">{polar ? (data.sun.polar === 'midnightSun' ? '极昼' : '极夜') : '剩余日照 · 今天'}</T>
          <View style={{ marginTop: 2 }}>
            {polar ? (
              <T role="statement">{data.sun.polar === 'midnightSun' ? '太阳不会落下' : '太阳不会升起'}</T>
            ) : (
              <Figure size="hero" pairs={[{ n: parts.h, u: 'h' }, { n: parts.m, u: 'm' }]} />
            )}
          </View>
          <T role="statement" style={{ marginTop: 6 }}>
            {polar ? '这一纬度今天没有日出日落' : `${data.sun.sunset} 日落`}
          </T>
          <T role="note" style={{ marginTop: 3 }}>昼长 {formatDuration(data.sun.dayLengthMinutes)}</T>
        </View>

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.heroToPanel }}>
          <Panel variant="hero">
            <PanelHead title="太阳路径" summary={`现在 ${Math.round(position.altitude)}° · ${compassZh(position.azimuth)}`} />
            <SunArc progress={progress} width={chartW} height={140} />
            <Stamps
              items={[
                { label: '日出', value: data.sun.sunrise },
                { label: '正午', value: data.sun.solarNoon },
                { label: '日落', value: data.sun.sunset },
              ]}
            />
          </Panel>
        </View>

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.panelGap }}>
          <SingleRowPanel icon="sun" title={`黄金时刻 ${data.sun.goldenHour}`} sub="低角度暖光 · 查看天文详情" onPress={() => setExpanded(!expanded)} />
          {expanded ? <Panel variant="list" padded={false} style={{ marginTop: layout.panelGap }}>
            <Row first icon="sunset" title="蓝调时刻" sub="日落后的暮光" value={data.sun.blueHour} />
            <Row icon="clock" title="太阳正午" sub="影子最短的时刻" value={data.sun.solarNoon} />
            <Row icon="chart" title="昼长" sub="日出到日落" value={formatDuration(data.sun.dayLengthMinutes)} />
          </Panel> : null}
        </View>
      </ScrollView>

      {/* sticky 主按钮：全屏唯一的一处 glow 填充 */}
      <View style={[styles.sticky, { paddingBottom: Math.max(insets.bottom, 16) }]} pointerEvents="box-none">
        <PrimaryButton label="每天日出提醒我" icon="bell" onPress={() => router.push('/settings')} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sticky: {
    position: 'absolute',
    left: layout.pageMarginList,
    right: layout.pageMarginList,
    bottom: 0,
    paddingTop: spacing['6'],
  },
});

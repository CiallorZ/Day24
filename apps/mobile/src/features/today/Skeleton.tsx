/**
 * 骨架屏：结构与真内容一致（同样的圆角与间距），只是里面是 well 色块。
 * 不用 shimmer —— 呼吸动画在弱机上就是掉帧，静态灰块 + 一次淡入更「静」。
 */
import { StyleSheet, View, type DimensionValue } from 'react-native';
import { layout, radius } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { Atmosphere } from '@/components/Atmosphere';

function Block({ h, w = '100%', r = radius.tile }: { h: number; w?: DimensionValue; r?: number }) {
  const { c } = useTheme();
  return <View style={{ height: h, width: w, borderRadius: r, backgroundColor: c.well }} />;
}

export function CloudySkeleton({ insets, safeBottom }: { insets: number; safeBottom: number }) {
  return (
    <View style={{ flex: 1 }}>
      <Atmosphere variant="quiet" />
      <View style={[styles.body, { paddingTop: insets + 8, paddingBottom: safeBottom }]}>
        <View style={styles.toolbar}>
          <Block h={44} w={150} r={radius.capsule} />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Block h={44} w={44} r={radius.circle} />
            <Block h={44} w={44} r={radius.circle} />
          </View>
        </View>
        <View style={{ paddingHorizontal: layout.pageMarginHero, marginTop: 26 }}>
          <Block h={12} w={40} r={6} />
          <View style={{ marginTop: 10 }}>
            <Block h={72} w={150} r={18} />
          </View>
          <View style={{ marginTop: 8 }}>
            <Block h={14} w={120} r={7} />
          </View>
        </View>
        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: 24 }}>
          <Block h={184} r={radius.heroPanel} />
        </View>
        <View style={[styles.qa, { paddingHorizontal: layout.pageMarginList }]}>
          {[0, 1, 2].map((i) => (
            <Block key={i} h={76} w={'31%'} r={radius.tile} />
          ))}
        </View>
        <View style={{ paddingHorizontal: layout.pageMarginList }}>
          <Block h={72} r={radius.tile} />
        </View>
        <View style={{ alignItems: 'center', marginTop: 14 }}>
          <Block h={10} w={160} r={5} />
        </View>
      </View>
    </View>
  );
}

/** 逐时 / 预报还没有数据时的安静占位，结构跟面板一致，不做呼吸动画。 */
export function QuietSkeleton({ insets, safeBottom }: { insets: number; safeBottom: number }) {
  return (
    <View style={{ flex: 1 }}>
      <Atmosphere variant="quiet" />
      <View style={[styles.body, { paddingTop: insets + 8, paddingBottom: safeBottom }]}>
        <View style={styles.toolbar}>
          <Block h={44} w={150} r={radius.capsule} />
          <Block h={44} w={44} r={radius.circle} />
        </View>
        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: 22 }}>
          <Block h={28} w={96} r={8} />
          <View style={{ marginTop: 16 }}><Block h={168} r={radius.heroPanel} /></View>
          <View style={{ marginTop: layout.panelGap }}><Block h={132} r={radius.tile} /></View>
          <View style={{ marginTop: layout.panelGap }}><Block h={220} r={radius.tile} /></View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1 },
  toolbar: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: layout.pageMarginHero },
  qa: { flexDirection: 'row', justifyContent: 'space-between', marginTop: layout.panelGap, marginBottom: layout.panelGap },
});

import { memo, useMemo, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, G, LinearGradient, Path, Stop, Text as SvgText } from 'react-native-svg';
import { LinearGradient as Ribbon } from 'expo-linear-gradient';
import type { ScreenBundle } from '@day24/contract';
import { arcPoints, smoothPath, splitByProgress } from '@day24/core';
import { GlassSurface } from '@/components/glass';
import { T } from '@/components/primitives';
import { Icon, type IconName } from '@/design/icons';
import { useTheme } from '@/design/theme';
import { layout, motion, radius, stroke, type as typeScale } from '@/design/tokens';
import { font, tabular } from '@/design/typography';
import { FIGURE_MAX_FONT_SCALE } from '@/lib/figureA11y';
import { metricReadings } from './metricReadings';
import { solarReading } from '../../lib/sunDetail';

type Props = {
  data: ScreenBundle;
  now: Date;
  hour12: boolean;
  onUv: () => void;
  onSun: () => void;
};

type TileProps = {
  title: string;
  icon: IconName;
  label: string;
  sizing: { single: boolean; padding: number; contentWidth: number; labelSize: number };
  children: ReactNode;
  onPress?: () => void;
  hint?: string;
};

/** 内外容器一起拉伸，任一侧文案换行时两张卡仍然等高。 */
function Tile({ title, icon, label, sizing, children, onPress, hint }: TileProps) {
  const { c } = useTheme();
  const press = useSharedValue(0);
  // 放大字体时先给标题让出装饰图标的位置，保留可点击卡片的箭头。
  const showIcon = title.length * sizing.labelSize + layout.rowIconSize + 5 + (onPress ? 19 : 0) <= sizing.contentWidth;
  const cell = sizing.single ? styles.full : styles.cell;
  const surface = (
    <GlassSurface tone="sheet" shapeRadius={radius.tile} allowBlur={false}
      highlight={onPress ? press : undefined} containerStyle={styles.grow}
      style={[styles.body, { paddingHorizontal: sizing.padding }]}>
      <View style={styles.head}>
        {showIcon && <Icon name={icon} size={layout.rowIconSize} color={c.ink2} />}
        <T role="label" style={styles.cell}>{title}</T>
        {onPress && <Icon name="chevron" size={14} color={c.ink2} />}
      </View>
      {children}
    </GlassSurface>
  );
  if (!onPress) return (
    <View style={cell} accessible accessibilityRole="text" accessibilityLabel={label}>{surface}</View>
  );
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} onPress={onPress}
      onPressIn={() => { press.value = withTiming(1, { duration: motion.lgPressedFadeMs }); }}
      onPressOut={() => { press.value = withTiming(0, { duration: motion.lgReleaseFadeMs }); }}
      style={({ pressed }) => [cell, pressed && styles.pressed]}>
      {surface}
    </Pressable>
  );
}

function Reading({ value, unit, small }: { value?: string; unit?: string; small?: boolean }) {
  const { c } = useTheme();
  return (
    <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={FIGURE_MAX_FONT_SCALE}
      style={[font(!value || small ? 'keyWord' : 'tileFigure'), tabular(), { color: c.ink }]}>
      {value ?? '暂缺'}
      {value && unit ? <Text style={[font('tileUnit'), { color: c.ink2 }]}> {unit}</Text> : null}
    </Text>
  );
}

type Meter = { fraction: number; text: string; note: string };

function Bar({ kind, reading, left, right, splitNote }: {
  splitNote: boolean;
  kind: 'uv' | 'humidity' | 'feels'; reading: Meter | null; left: string; right: string;
}) {
  const { c, isDark } = useTheme();
  const position = `${(reading?.fraction ?? 0) * 100}%` as const;
  return (
    <>
      <Reading value={reading?.text} />
      {reading && <T role="note">{splitNote ? reading.note.replace('，', '\n') : reading.note}</T>}
      <View style={styles.barArea}>
        {kind === 'feels' && (
          <View style={styles.ticks}>
            {Array.from({ length: 31 }, (_, i) => (
              <View key={i} style={{ width: 1, height: i % 5 === 0 ? 12 : 5, backgroundColor: i % 5 === 0 ? c.ink2 : c.ink3 }} />
            ))}
          </View>
        )}
        <View style={[styles.track, { backgroundColor: c.lgSliderTrack }]}>
          {reading && <>
            {kind === 'uv' ? (
              <Ribbon colors={[c.success, c.success, c.alertYellow, c.alertOrange, c.alertRed, c.alertRed]}
                locations={[0, 2 / 15, 4 / 15, 7 / 15, 11 / 15, 1]} start={[0, 0]} end={[1, 0]} style={styles.track} />
            ) : kind === 'humidity' ? (
              <View style={[styles.track, { width: position, backgroundColor: c.alertBlue }]} />
            ) : (
              <Ribbon colors={[c.alertBlue, isDark ? c.ink2 : c.ridge, c.glow, c.alertOrange]} start={[0, 0]} end={[1, 0]} style={styles.track} />
            )}
            <View style={[styles.dot, { left: position, borderColor: c.canvas, backgroundColor: c.ink }]} />
          </>}
        </View>
        <View style={styles.ends}>
          <T role="note" tabularNums>{left}</T><T role="note" tabularNums>{right}</T>
        </View>
      </View>
    </>
  );
}

// 刻度在同一路径上绘制，避免为每一度创建独立的原生节点。
function ticks(count: number, sweep: number, major: number) {
  const segments = [];
  for (let i = 0; i <= count; i++) {
    const angle = (i / count - 0.5) * sweep * Math.PI / 180;
    const point = (r: number) => `${(50 + r * Math.sin(angle)).toFixed(2)} ${(50 - r * Math.cos(angle)).toFixed(2)}`;
    segments.push(`M${point(48)}L${point(i % major === 0 ? 41 : 45)}`);
  }
  return segments.join('');
}

const compassTicks = ticks(48, 360, 6);
const gaugeTicks = ticks(40, 180, 5);

const Compass = memo(function Compass({ bearing }: { bearing?: number }) {
  const { c } = useTheme();
  return (
    <Svg width="100%" height={106} viewBox="0 0 100 100">
      <Path d={compassTicks} stroke={c.ink2} strokeWidth={1.25} strokeLinecap="round" />
      {(['北', '东', '南', '西'] as const).map((point, i) => (
        <SvgText key={point} x={[50, 82, 50, 18][i]} y={[22, 55, 88, 55][i]} textAnchor="middle"
          fontSize={typeScale.roles.callout.size} fill={i === 0 ? c.ink : c.ink2}>{point}</SvgText>
      ))}
      {bearing !== undefined && (
        <G rotation={bearing} origin="50, 50">
          <Path d="M50 28L56 50H44Z" fill={c.tint} />
          <Path d="M50 72L56 50H44Z" fill={c.ink3} />
          <Circle cx={50} cy={50} r={4} stroke={c.canvas} strokeWidth={2} fill={c.ink} />
        </G>
      )}
    </Svg>
  );
});

const PressureGauge = memo(function PressureGauge({ fraction }: { fraction?: number }) {
  const { c, isDark } = useTheme();
  return (
    <Svg width="100%" height={82} viewBox="0 0 100 68">
      <Defs>
        <LinearGradient id="pressure" x1="0%" x2="100%" y1="0%" y2="0%">
          <Stop offset="0" stopColor={c.alertBlue} /><Stop offset="0.5" stopColor={isDark ? c.ink2 : c.ridge} />
          <Stop offset="1" stopColor={c.tint} />
        </LinearGradient>
      </Defs>
      <Path d={gaugeTicks} stroke={c.ink2} strokeWidth={1.1} strokeLinecap="round" />
      <Path d="M13 50A37 37 0 0 1 87 50" fill="none" stroke="url(#pressure)" strokeWidth={3} strokeLinecap="round" />
      {fraction !== undefined && (
        <G rotation={(fraction - 0.5) * 180} origin="50, 50">
          <Path d="M50 11L53 50H47Z" fill={c.ink} />
          <Circle cx={50} cy={50} r={5} fill={c.tint} stroke={c.canvas} strokeWidth={2} />
        </G>
      )}
      <SvgText x={9} y={64} textAnchor="middle" fontSize={typeScale.roles.callout.size} fill={c.ink2}>低</SvgText>
      <SvgText x={91} y={64} textAnchor="middle" fontSize={typeScale.roles.callout.size} fill={c.ink2}>高</SvgText>
    </Svg>
  );
});

const arc = arcPoints(144, 68, 120, 24);
const arcPath = smoothPath(arc);

function SunTrack({ sun }: { sun: ReturnType<typeof solarReading> }) {
  const { c } = useTheme();
  const point = sun.progress === undefined ? null : splitByProgress(arc, sun.progress);
  if (!sun.sunrise || !sun.sunset) return sun.night === undefined ? null : (
    <View style={styles.polar}>
      <Icon name={sun.night ? 'moon' : 'sun'} size={42} color={sun.night ? c.alertBlue : c.tint} />
    </View>
  );
  return (
    <View style={styles.plot}>
      <Svg width="100%" height={68} viewBox="-3 0 150 60">
        <Defs>
          <LinearGradient id="daylight" x1="0%" x2="0%" y1="0%" y2="100%">
            <Stop offset="0" stopColor={c.glow} stopOpacity={0.38} />
            <Stop offset="1" stopColor={c.glow} stopOpacity={0.03} />
          </LinearGradient>
        </Defs>
        {point && <Path d={arcPath + 'Z'} fill="url(#daylight)" />}
        <Path d="M0 54H144" stroke={c.ink3} strokeWidth={stroke.chartBaseline} />
        <Path d={arcPath} fill="none" stroke={c.ink2} strokeDasharray="2 5" strokeLinecap="round" strokeWidth={stroke.chartLineFuture} />
        {[6, 138].map(x => <Circle key={x} cx={x} cy={54} r={3} fill={c.canvas} stroke={c.ink2} strokeWidth={stroke.endPoint} />)}
        {point && <>
          <Path d={smoothPath(point.past)} fill="none" stroke={c.tint} strokeWidth={stroke.chartLine} strokeLinecap="round" />
          <Circle cx={point.at[0]} cy={point.at[1]} r={9} fill={c.glow} opacity={0.35} />
          <Circle cx={point.at[0]} cy={point.at[1]} r={5} fill={c.tint} stroke={c.canvas} strokeWidth={2} />
        </>}
      </Svg>
      <View style={[styles.ends, styles.clocks]}>
        <View style={styles.time}><Icon name="sunrise" size={14} color={c.ink2} /><T role="note" tabularNums>{sun.sunrise}</T></View>
        <View style={styles.time}><Icon name="sunset" size={14} color={c.ink2} /><T role="note" tabularNums>{sun.sunset}</T></View>
      </View>
    </View>
  );
}

const describe = (title: string, value: Meter | null) =>
  title + '，' + (value ? value.text + '，' + value.note : '暂缺');

export function MetricGrid({ data, now, hour12, onUv, onSun }: Props) {
  const { fontScale, width: screenWidth } = useWindowDimensions();
  const [width, setWidth] = useState(screenWidth);
  const padding = width < 330 || fontScale > 1.2 ? layout.panelGapTight : layout.panelPadX;
  const half = (width - layout.panelGap) / 2;
  const single = half - 2 * (padding + stroke.rim) < 7 * typeScale.roles.note.size * fontScale;
  const sizing = {
    single, padding, contentWidth: (single ? width : half) - 2 * (padding + stroke.rim),
    labelSize: typeScale.roles.label.size * fontScale,
  };
  // 双列卡片预留一个字的排版余量，放大字体时按语义把评价和建议分行。
  const splitNote = sizing.contentWidth < 8 * typeScale.roles.note.size * fontScale;
  const { uv, humidity, feels, pressure, wind } = useMemo(() => metricReadings(data), [data]);
  const sun = useMemo(() => solarReading(data, now, hour12), [data, now, hour12]);
  const sunLabel = [sun.title, sun.label, sun.sunrise && '日出 ' + sun.sunrise, sun.sunset && '日落 ' + sun.sunset].filter(Boolean).join('，');
  return (
    <View style={styles.grid} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
      <View style={styles.row}>
        <Tile title="紫外线" icon="uv" sizing={sizing} label={describe('紫外线指数', uv)} onPress={onUv} hint="查看防晒建议">
          <Bar splitNote={splitNote} kind="uv" reading={uv} left="0" right="15" />
        </Tile>
        <Tile title="湿度" icon="humidity" sizing={sizing} label={describe('相对湿度', humidity)}>
          <Bar splitNote={splitNote} kind="humidity" reading={humidity} left="0%" right="100%" />
        </Tile>
      </View>
      <View style={styles.row}>
        <Tile title="体感温度" icon="thermometer" sizing={sizing} label={describe('体感温度', feels)}>
          <Bar splitNote={splitNote} kind="feels" reading={feels} left={feels?.low ?? '冷'} right={feels?.high ?? '热'} />
        </Tile>
        <Tile title="风向风速" icon="wind" sizing={sizing} label={[wind.direction, wind.scale, wind.speed].filter(Boolean).join('，')}>
          <Reading value={wind.direction} unit={wind.scale} small />
          <View style={styles.plot}><Compass bearing={wind.bearing} /></View>
          <T role="note" tabularNums style={styles.speed}>{wind.speed}</T>
        </Tile>
      </View>
      <View style={styles.row}>
        <Tile title={sun.title} icon={sun.title === '日出日落' ? 'sun' : sun.night ? 'sunrise' : 'sunset'} sizing={sizing} label={sunLabel}
          onPress={onSun} hint="查看日出日落详情">
          <Reading value={sun.label} small />
          <SunTrack sun={sun} />
        </Tile>
        <Tile title="海平面气压" icon="layers" sizing={sizing} label={pressure ? '海平面气压，' + pressure.text + ' 百帕' : '海平面气压暂缺'}>
          <Reading value={pressure?.text} unit="hPa" />
          <View style={styles.plot}><PressureGauge fraction={pressure?.fraction} /></View>
        </Tile>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { alignSelf: 'stretch', gap: layout.panelGap },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: layout.panelGap },
  full: { width: '100%' },
  cell: { flex: 1, minWidth: 0 },
  grow: { flexGrow: 1 },
  body: { flexGrow: 1, paddingVertical: layout.panelPadY, gap: 8 },
  head: { flexDirection: 'row', gap: 5, alignItems: 'center' },
  pressed: { opacity: motion.pressOpacity },
  barArea: { marginTop: 'auto', paddingTop: layout.panelGap, gap: 10 },
  track: { height: 6, borderRadius: radius.progress },
  dot: { position: 'absolute', top: -3, marginLeft: -6, width: 12, height: 12, borderRadius: radius.circle, borderWidth: 2 },
  ticks: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  ends: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 4 },
  plot: { flexGrow: 1, justifyContent: 'center' },
  polar: { flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
  speed: { textAlign: 'center' },
  clocks: { rowGap: 6, marginTop: 6 },
  time: { flexDirection: 'row', gap: 5, alignItems: 'center' },
});

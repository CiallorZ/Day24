/**
 * 设计系统原语（docs/03 §5）。
 * 规则：这里没有一处字面量颜色/圆角/字号 —— 全部来自 design/tokens。
 * 拆分说明：M1 稳定后可把一个文件拆成 components/panel.tsx 等，导出名保持不变即可。
 */
import { useMotionPreference } from '@/lib/useMotionPreference';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Animated, { runOnJS, useSharedValue, withTiming, useAnimatedStyle } from 'react-native-reanimated';
import { withSpring } from 'react-native-reanimated';
import { layout, motion, radius, stroke, type as typeScale } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { figureScale, font, tabular, type FigureSize, type TypeRole } from '@/design/typography';
import { chipShadow } from '@/design/elevation';
import { Icon, type IconName } from '@/design/icons';
import { FIGURE_MAX_FONT_SCALE, countUpFrame, shouldAnimateCountUp } from '@/lib/figureA11y';
import { withAlpha } from '@/lib/color';
import { LinearGradient } from 'expo-linear-gradient';
import { GlassPressable, GlassSurface } from './glass';
import { finiteOr, lgSpring, positiveSize } from '@/lib/liquidGlassMotion';
import { clampIndex, segmentedIndexAfterSwipe } from '@/lib/glassGesture';
import { COMPONENT_MAX_WIDTH } from '@/lib/adaptiveLayout';
import { tabPositionDuringGesture } from '@/lib/tabMotion';

/* ============================ Text ============================ */

export function T({
  role,
  color,
  children,
  style,
  numberOfLines,
  tabularNums,
}: {
  role: TypeRole;
  color?: string;
  children: ReactNode;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  tabularNums?: boolean;
}) {
  const { c } = useTheme();
  const tokenColor = typeScale.roles[role].color;
  const textColor = tokenColor === 'text.secondary' ? c.ink2 : c.ink;
  return (
    <Text
      numberOfLines={numberOfLines}
      style={[font(role), { color: color ?? textColor }, tabularNums && tabular(), style]}
      maxFontSizeMultiplier={role === 'tabLabel' || role === 'axis' || role === 'stampLabel' ? 1.3 : undefined}
    >
      {children}
    </Text>
  );
}

/* ============================ Panel ============================ */

type PanelVariant = 'hero' | 'list' | 'tile' | 'single' | 'plain';

const PANEL_RADIUS: Record<PanelVariant, number> = {
  hero: radius.heroPanel,
  list: radius.panel,
  tile: radius.tile,
  single: radius.tile,
  plain: radius.panel,
};

/**
 * 面板 = 玻璃。**不做实时模糊**：背后永远是我们自己画的平滑渐变，
 * 半透明白 + 白边 + 一层柔和阴影在观感上等价，成本却从「每帧采样」降到「一次合成」。
 */
export function Panel({
  variant = 'plain',
  children,
  style,
  padded = true,
}: {
  variant?: PanelVariant;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  padded?: boolean;
}) {
  return (
    <GlassSurface
      tone={variant === 'hero' ? 'control' : 'sheet'}
      material={variant === 'hero' ? 'clear' : 'regular'}
      shapeRadius={PANEL_RADIUS[variant]}
      allowBlur={false}
      containerStyle={style}
      style={{
        paddingHorizontal: padded ? layout.panelPadX : 0,
        paddingVertical: padded ? layout.panelPadY : 0,
      }}
    >
      {children}
    </GlassSurface>
  );
}

/** 面板头：左标题 / 右摘要（15pt 灰，tabular） */
export function PanelHead({ title, summary, separateSummary = false }: { title: string; summary?: string; separateSummary?: boolean }) {
  const { width, fontScale } = useWindowDimensions();
  const stacked = summary !== undefined && (separateSummary || width < 360 || fontScale > 1.2 || summary.length > 14);
  return (
    <View style={[styles.panelHead, stacked && { flexDirection: 'column', alignItems: 'stretch', gap: 4 }]}>
      <T role="panelTitle" style={{ flexShrink: 1, minWidth: 0 }}>{title}</T>
      {summary ? (
        <T role="note" tabularNums style={{ flexShrink: 1, minWidth: 0, maxWidth: stacked ? '100%' : '54%', textAlign: stacked ? 'left' : 'right' }}>
          {summary}
        </T>
      ) : null}
    </View>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <View style={{ paddingHorizontal: 4, paddingBottom: 2 }}>
      <T role="sectionLabel">{children}</T>
    </View>
  );
}

/* ============================ Figure ============================ */

function CountUp({ value, style }: { value: number; style: TextStyle }) {
  const reduced = useMotionPreference();
  const animate = shouldAnimateCountUp(reduced);
  const target = Math.round(value);
  const [display, setDisplay] = useState(() => (animate ? 0 : target));
  const displayRef = useRef(display);

  useEffect(() => {
    if (!animate) {
      displayRef.current = target;
      setDisplay(target);
      return;
    }
    const from = displayRef.current;
    if (from === target) return;
    const startedAt = Date.now();
    let frame = 0;
    let cancelled = false;
    const tick = () => {
      if (cancelled) return;
      const elapsed = Date.now() - startedAt;
      const next = countUpFrame(from, target, elapsed / motion.duration.count);
      displayRef.current = next;
      setDisplay(next);
      if (elapsed < motion.duration.count) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [animate, target]);

  return (
    <Text
      allowFontScaling
      maxFontSizeMultiplier={FIGURE_MAX_FONT_SCALE}
      style={[style, { padding: 0 }]}
    >
      {display}
    </Text>
  );
}

export type FigurePair = { n: string | number; u?: string; animate?: boolean };

/**
 * 大数字：数字 500 字重、单位 40% 灰、同基线；两对之间 13% 字号间距。
 * 96 / 64 / 36 三档，对应 hero / panel / tile。
 */
export function Figure({
  size = 'hero',
  pairs,
  color,
  unitColor,
}: {
  size?: FigureSize;
  pairs: FigurePair[];
  color?: string;
  unitColor?: string;
}) {
  const { c } = useTheme();
  const s = figureScale[size];
  return (
    <View style={[styles.figure, { marginTop: 2 }]}>
      {pairs.map((p, i) => (
        <View key={i} style={[styles.pair, i > 0 && { marginLeft: s.pairGap }]}>
          {typeof p.n === 'number' && p.animate ? (
            <CountUp
              value={p.n}
              style={{
                fontSize: s.size,
                fontWeight: s.weight,
                letterSpacing: s.tracking,
                color: color ?? c.ink,
                includeFontPadding: false,
              }}
            />
          ) : (
            <Text
              allowFontScaling
              maxFontSizeMultiplier={FIGURE_MAX_FONT_SCALE}
              style={{
                fontSize: s.size,
                fontWeight: s.weight,
                letterSpacing: s.tracking,
                color: color ?? c.ink,
                fontVariant: ['proportional-nums'],
                includeFontPadding: false,
              }}
            >
              {p.n}
            </Text>
          )}
          {p.u ? (
            <Text
              allowFontScaling
              maxFontSizeMultiplier={FIGURE_MAX_FONT_SCALE}
              style={{
                fontSize: s.unit,
                fontWeight: s.weight,
                color: unitColor ?? c.ink2,
                marginLeft: s.gap,
                includeFontPadding: false,
              }}
            >
              {p.u}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

/* ============================ Row ============================ */

export type RowProps = {
  titleIcon?: ReactNode;
  icon?: IconName;
  title: string;
  sub?: string;
  value?: string;
  current?: boolean;
  past?: boolean;
  chevron?: boolean;
  onPress?: () => void;
  first?: boolean;
};

/** 行：54pt 单行 / 66pt 带副行；分隔线 0.5pt、左缩进 60、最后一行不画 */
export function Row({ icon, titleIcon, title, sub, value, current, past, chevron, onPress, first }: RowProps) {
  const { c } = useTheme();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const iconColor = current ? c.tint : past ? c.ink3 : c.ink2;
  const body = (
    <View style={[styles.row, { minHeight: sub ? layout.rowDouble : layout.rowSingle, paddingVertical: sub ? 10 : 0 }]}>
      {!first ? (
        <View style={[styles.separator, { backgroundColor: c.hairline, left: layout.rowSeparatorInset }]} />
      ) : null}
      {icon ? (
        <View style={[styles.rowIcon, { width: layout.rowIconColumn }]}>
          <Icon name={icon} size={layout.rowIconSize} color={iconColor} />
        </View>
      ) : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <T role={current ? 'rowTitleCurrent' : 'rowTitle'} color={past ? c.ink2 : undefined}>
          {titleIcon ? <>{titleIcon} </> : null}{title}
        </T>
        {sub ? (
          <T role="note" color={current ? c.tint : c.ink2} style={{ marginTop: 2 }}>
            {sub}
          </T>
        ) : null}
      </View>
      {value !== undefined ? (
        <T role={current ? 'rowValueCurrent' : 'rowValue'} tabularNums numberOfLines={1} style={{ flexShrink: 1, maxWidth: '48%', textAlign: 'right' }}>
          {value}
        </T>
      ) : null}
      {chevron ? (
        <View style={{ marginLeft: 8 }}>
          <Icon name="chevron" size={15} color={c.ink3} />
        </View>
      ) : null}
    </View>
  );

  if (!onPress) return body;
  return (
    <Pressable
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      accessibilityRole="button"
      accessibilityLabel={[title, sub, value].filter(Boolean).join('，')}
      style={({ pressed }) => [
        { borderRadius: (sub ? layout.rowDouble : layout.rowSingle) * layout.lgRowRadiusScale, borderWidth: 2, borderColor: 'transparent' },
        pressed || hovered ? { backgroundColor: c.lgHighlight, opacity: 1 } : null,
        focused ? { borderWidth: 2, borderColor: c.tint } : null,
      ]}
    >
      {body}
    </Pressable>
  );
}



export function TextButton({ label, onPress, accessibilityLabel, disabled = false }: {
  label: string;
  onPress: () => void;
  accessibilityLabel?: string;
  disabled?: boolean;
}) {
  const { c } = useTheme();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={({ pressed }) => [
        styles.textButton,
        (pressed || hovered) && { backgroundColor: c.lgHighlight },
        focused && { borderColor: c.tint },
        disabled && { opacity: motion.pressDisabledOpacity },
      ]}
    >
      <T role="button" color={c.ink}>{label}</T>
    </Pressable>
  );
}

/* ============================ Stamps ============================ */

type StampItem = { label: string; value: string; accent?: boolean; onPress?: () => void; accessibilityHint?: string };

function StampButton({ item, trailing, children }: { item: StampItem; trailing: boolean; children: ReactNode }) {
  const { c } = useTheme();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.label} ${item.value}`}
      accessibilityHint={item.accessibilityHint}
      hitSlop={10}
      onPress={item.onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={({ pressed }) => [
        { alignItems: trailing ? 'flex-end' : 'flex-start', borderRadius: radius.tile, borderWidth: 2, borderColor: 'transparent' },
        (pressed || hovered) && { backgroundColor: c.lgHighlight },
        pressed && { opacity: motion.pressOpacity },
        focused && { borderColor: c.tint },
      ]}
    >
      {children}
    </Pressable>
  );
}

/** 印章：首列左、末列右、中间列居中；两列时左一右一。带 onPress 的项可点按。 */
export function Stamps({ items }: { items: StampItem[] }) {
  const { c } = useTheme();
  const last = items.length - 1;
  return (
    <View style={styles.stamps}>
      {items.map((it, i) => {
        const trailing = i === last && i > 0;
        const content = (
          <>
            <T role="stampLabel">{it.label}</T>
            <T role="stampValue" tabularNums color={it.accent ? c.tint : undefined} style={{ marginTop: 2 }}>
              {it.value}
            </T>
          </>
        );
        return (
          <View key={it.label} style={[{ flex: 1, minWidth: 0 }, items.length > 2 && i > 0 && !trailing && { alignItems: 'center' }, trailing && { alignItems: 'flex-end' }]}>
            {it.onPress ? (
              <StampButton item={it} trailing={trailing}>{content}</StampButton>
            ) : content}
          </View>
        );
      })}
    </View>
  );
}

/* ============================ Segmented ============================ */

function SegmentedOption({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const { c } = useTheme();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={({ pressed }) => [
        styles.segmentItem,
        (pressed || hovered) && { backgroundColor: c.lgHighlight },
        pressed && { opacity: motion.pressOpacity },
        focused && { borderColor: c.tint },
      ]}
    >
      <Text style={[font(selected ? 'segmentedSelected' : 'segmented'), { color: selected ? c.lgAccent : c.ink2, textAlign: 'center' }]}>
        {label}
      </Text>
    </Pressable>
  );
}


export function Segmented<T extends string>({
  items,
  value,
  onChange,
}: {
  items: Array<{ key: T; label: string }>;
  value: T;
  onChange: (key: T) => void;
}) {
  const { c, isDark } = useTheme();
  const reduced = useMotionPreference();
  const index = Math.max(0, items.findIndex((i) => i.key === value));
  const x = useSharedValue(index);
  const [trackWidth, setTrackWidth] = useState(0);

  useEffect(() => {
    x.value = reduced ? index : withSpring(index, lgSpring('lensMove'));
  }, [index, reduced, x]);

  const itemWidth = positiveSize(Math.max(0, trackWidth - layout.segmentedInset * 2) / Math.max(1, items.length), 1);
  const pill = useAnimatedStyle(() => ({
    transform: [{ translateX: finiteOr(x.value, 0) * itemWidth }],
    width: itemWidth,
  }));
  const commitIndex = (next: number) => {
    const clamped = clampIndex(next, items.length);
    const item = items[clamped];
    if (item) onChange(item.key);
  };
  const swipe = Gesture.Pan()
    .activeOffsetX([-10, 10])
    .failOffsetY([-18, 18])
    .onUpdate((event) => {
      if (!reduced) x.value = tabPositionDuringGesture(index, event.translationX, itemWidth, items.length);
    })
    .onEnd((event) => {
      const next = segmentedIndexAfterSwipe(index, event.translationX, event.velocityX, itemWidth, items.length);
      x.value = reduced ? next : withSpring(next, lgSpring('lensMove'));
      if (next !== index) runOnJS(commitIndex)(next);
    })
    .onFinalize((_event, success) => {
      if (!success) x.value = reduced ? index : withSpring(index, lgSpring('lensMove'));
    });

  return (
    <GestureDetector gesture={swipe}>
      <View onLayout={(event) => setTrackWidth(finiteOr(event.nativeEvent.layout.width, 0))} style={styles.segmentHost}>
        <View style={[styles.segmentTrack, { backgroundColor: c.lgTrack, borderRadius: radius.capsule }]}>
          <Animated.View
            style={[
              styles.segmentPill,
              pill as never,
              {
                backgroundColor: c.lgPill,
                borderColor: withAlpha(c.lgAccent, isDark ? 0.28 : 0.22),
                borderRadius: radius.capsule,
                ...chipShadow(c.ink, isDark),
              },
            ]}
          >
            <LinearGradient pointerEvents="none" colors={[withAlpha(c.markerRing, isDark ? 0.16 : 0.54), withAlpha(c.markerRing, 0), withAlpha(c.lgAccent, 0.06)]}
              start={{ x: 0.24, y: 0 }} end={{ x: 0.76, y: 1 }} style={StyleSheet.absoluteFill} />
          </Animated.View>
          {items.map((it) => (
            <SegmentedOption key={it.key} label={it.label} selected={it.key === value} onPress={() => onChange(it.key)} />
          ))}
        </View>
      </View>
    </GestureDetector>
  );
}

/* ============================ Quick actions / tiles ============================ */

export function QuickActions({
  items,
}: {
  items: Array<{ key: string; icon: IconName; label: string; accessibilityLabel?: string; accent?: boolean; onPress?: () => void }>;
}) {
  const { c } = useTheme();
  const { fontScale } = useWindowDimensions();
  const [availableWidth, setAvailableWidth] = useState(0);
  const twoColumns = (availableWidth > 0 && availableWidth < 345) || fontScale > 1.25;
  return (
    <View
      onLayout={(event) => setAvailableWidth(event.nativeEvent.layout.width)}
      style={[styles.qaRow, twoColumns && { flexWrap: 'wrap' }]}
    >
      {items.map((it) => (
        <GlassPressable
          key={it.key}
          accessibilityRole="button"
          accessibilityLabel={it.accessibilityLabel ?? it.label}
          onPress={it.onPress}
          tone="control"
          shapeRadius={radius.tile}
          containerStyle={twoColumns ? styles.qaTileWrapTwo : styles.qaTileWrap}
          style={styles.qaTile}
        >
          <Icon name={it.icon} size={22} color={it.accent ? c.tint : c.ink2} />
          <Text style={[font('chip'), { color: c.ink, marginTop: 7, textAlign: 'center' }]}>
            {it.label}
          </Text>
        </GlassPressable>
      ))}
    </View>
  );
}

export function StatTile({ label, pairs, note }: { label: string; pairs: FigurePair[]; note?: string }) {
  return (
    <Panel variant="tile" style={{ flex: 1 }}>
      <T role="label">{label}</T>
      <Figure size="tile" pairs={pairs} />
      {note ? (
        <T role="note" style={{ marginTop: 1 }}>
          {note}
        </T>
      ) : null}
    </Panel>
  );
}

/** 单行面板：72pt，22pt 图标 + 17/500 标题 + 15 灰副行 + chevron */
export function SingleRowPanel({
  icon,
  title,
  sub,
  accent = true,
  onPress,
}: {
  icon: IconName;
  title: string;
  sub?: string;
  accent?: boolean;
  onPress?: () => void;
}) {
  const { c } = useTheme();
  return (
    <GlassPressable
      accessibilityRole="button"
      accessibilityLabel={[title, sub].filter(Boolean).join('，')}
      onPress={onPress}
      tone="control"
      shapeRadius={radius.tile}
      style={styles.singleRow}
    >
      <Icon name={icon} size={22} color={accent ? c.tint : c.ink2} />
      <View style={{ flex: 1, marginLeft: 14, minWidth: 0 }}>
        <T role="rowTitleCurrent">{title}</T>
        {sub ? (
          <T role="note" style={{ marginTop: 2 }}>
            {sub}
          </T>
        ) : null}
      </View>
      <Icon name="chevron" size={15} color={c.ink3} />
    </GlassPressable>
  );
}

/* ============================ styles ============================ */

const styles = StyleSheet.create({
  panel: {
    borderTopWidth: stroke.rim,
    borderBottomWidth: stroke.rim,
    overflow: 'hidden',
  },
  panelHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 12,
  },
  figure: { flexDirection: 'row', alignItems: 'baseline' },
  pair: { flexDirection: 'row', alignItems: 'baseline' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: layout.panelPadX,
    gap: layout.rowIconGap,
  },
  rowIcon: { alignItems: 'center', justifyContent: 'center' },
  separator: { position: 'absolute', top: 0, right: 0, height: StyleSheet.hairlineWidth },
  stamps: { flexDirection: 'row', marginTop: 10, paddingHorizontal: 2 },
  segmentTrack: {
    flexDirection: 'row',
    minHeight: layout.lgSegmentedHeight,
    padding: layout.segmentedInset,
    position: 'relative',
  },
  segmentHost: { width: '100%' },
  segmentPill: { position: 'absolute', top: 2, bottom: 2, left: 2, overflow: 'hidden', borderWidth: stroke.hairline },
  segmentItem: { flex: 1, minHeight: layout.controlMinTarget, alignItems: 'center', justifyContent: 'center', paddingVertical: 5, paddingHorizontal: 4, borderRadius: radius.capsule, borderWidth: 2, borderColor: 'transparent' },
  textButton: { minHeight: layout.controlMinTarget, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, borderRadius: radius.capsule, borderWidth: 2, borderColor: 'transparent' },
  qaRow: { flexDirection: 'row', gap: 10, width: '100%', maxWidth: COMPONENT_MAX_WIDTH, alignSelf: 'center' },
  qaTileWrap: { flex: 1, minWidth: 0 },
  qaTileWrapTwo: { flexBasis: '46%', flexGrow: 1, minWidth: 0 },
  qaTile: {
    minHeight: 72,
    paddingVertical: 8,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  singleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 72,
    paddingVertical: 10,
    paddingHorizontal: 18,
  },
});

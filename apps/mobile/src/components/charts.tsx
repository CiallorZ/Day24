/**
 * 图表：一个面板 = 一张 Skia canvas（docs/06 §3）。
 * 路径字符串由 @day24/core 的纯函数算好（有单测），Skia 只负责画 ——
 * 因此滚动时没有逐帧对象分配，也没有每帧 React 重渲染。
 */
import { memo, useEffect, useMemo, useState } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import { Canvas, Circle, DashPathEffect, Group, LinearGradient, Path, RadialGradient, RoundedRect, vec } from '@shopify/react-native-skia';
import { cancelAnimation, Easing, useDerivedValue, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useIsFocused } from 'expo-router';
import { arcPoints, smoothPath, splitAtNow, splitByProgress, type Point } from '@day24/core';
import { motion, stroke } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { font } from '@/design/typography';
import { withAlpha } from '@/lib/color';
import { deviceTier } from '@/lib/deviceTier';

/* ---------------- 温度曲线 ---------------- */

export const Curve = memo(function Curve({
  values,
  nowIndex,
  width,
  height,
  padTop = 16,
  padBottom = 18,
  showArea = true,
  accessibilityLabel,
}: {
  values: number[];
  nowIndex: number;
  width: number;
  height: number;
  padTop?: number;
  padBottom?: number;
  showArea?: boolean;
  accessibilityLabel?: string;
}) {
  const { c, isDark } = useTheme();
  const focused = useIsFocused();
  const inset = 10;
  const plotWidth = width - inset * 2;

  const geo = useMemo(
    () => splitAtNow(values, nowIndex, plotWidth, height, padTop, padBottom),
    [values, nowIndex, plotWidth, height, padTop, padBottom]
  );
  const baseY = height - padBottom + 4;
  const pastPath = useMemo(() => smoothPath(geo.past), [geo.past]);
  const futurePath = useMemo(() => smoothPath(geo.future), [geo.future]);
  const area = useMemo(() => {
    if (!showArea) return '';
    return `${smoothPath(geo.points)}L${plotWidth} ${baseY}L0 ${baseY}Z`;
  }, [geo.points, showArea, plotWidth, baseY]);

  if (!focused && deviceTier() !== 'high') {
    return <View style={{ width: width + 28, height: height + 12, marginHorizontal: -14, marginVertical: -6 }} />;
  }

  return (
    <Canvas style={{ width: width + 28, height: height + 12, marginHorizontal: -14, marginVertical: -6 }} accessible={Boolean(accessibilityLabel)} accessibilityLabel={accessibilityLabel}>
      <Group transform={[{ translateX: inset + 14 }, { translateY: 6 }]}>
      {showArea ? (
        <Path path={area}>
          <LinearGradient
            start={vec(0, 0)}
            end={vec(0, height)}
            colors={[withAlpha(c.glow, isDark ? 0.20 : 0.42), withAlpha(c.glow, isDark ? 0.02 : 0.04)]}
            positions={[0, 1]}
          />
        </Path>
      ) : null}

      <Path path={`M0 ${baseY}L${plotWidth} ${baseY}`} style="stroke" strokeWidth={stroke.chartBaseline} color={c.hairline} />
      <Path path={pastPath} style="stroke" strokeWidth={stroke.chartLine} strokeCap="round" color={c.tint} strokeJoin="round" />
      <Path
        path={futurePath}
        style="stroke"
        strokeWidth={stroke.chartLineFuture}
        strokeCap="round"
        color={isDark ? c.ink2 : c.ink3}
        strokeJoin="round"
      >
        <DashPathEffect intervals={[1, 5]} />
      </Path>

      {/* 两端空心点 */}
      <Circle cx={0} cy={geo.points[0]![1]} r={4} color={c.ink3} style="stroke" strokeWidth={stroke.endPoint} />
      <Circle cx={plotWidth} cy={geo.points[geo.points.length - 1]![1]} r={4} color={c.ink3} style="stroke" strokeWidth={stroke.endPoint} />

      <NowMarker x={geo.now[0]} y={geo.now[1]} radius={20} active={focused} />
      </Group>
    </Canvas>
  );
});

/* ---------------- 现在点（风格的签名） ---------------- */

export function NowMarker({ x, y, radius = 30, active = false }: { x: number; y: number; radius?: number; active?: boolean }) {
  const { c } = useTheme();
  const reduced = useReducedMotion();
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const breath = useSharedValue(0);
  const haloRadius = useDerivedValue(() => radius * (1 + (motion.markerBreathScale - 1) * (0.5 - 0.5 * Math.cos(breath.value * Math.PI * 2))));

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setForeground(state === 'active'));
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    breath.value = 0;
    // Mid-tier devices keep the marker and halo, but avoid continuously
    // redrawing every mounted Skia chart, including charts below the fold.
    const timer = active && foreground && !reduced && deviceTier() === 'high' ? setTimeout(() => {
      breath.value = withRepeat(withTiming(1, { duration: motion.duration.breathe * 2, easing: Easing.linear }), -1, false);
    }, motion.duration.base) : undefined;
    return () => {
      if (timer !== undefined) clearTimeout(timer);
      cancelAnimation(breath);
    };
  }, [breath, active, foreground, reduced]);

  return (
    <Group>
      <Circle cx={x} cy={y} r={haloRadius} opacity={0.9}>
        <RadialGradient
          c={vec(x, y)}
          r={haloRadius}
          colors={[withAlpha(c.glow, 0.8), withAlpha(c.glow, 0.2), withAlpha(c.glow, 0)]}
          positions={[0, 0.6, 1]}
        />
      </Circle>
      <Circle cx={x} cy={y} r={9.5} color={c.markerRing} />
      <Circle cx={x} cy={y} r={5.6} color={c.tint} />
    </Group>
  );
}

/* ---------------- 降水柱 ---------------- */

export function Bars({
  values,
  width,
  height,
  nowIndex,
  labels,
  nowLabel,
}: {
  values: Array<number | null>;
  width: number;
  height: number;
  nowIndex: number;
  labels: string[];
  nowLabel: number;
}) {
  const { c } = useTheme();
  const n = values.length;
  const gap = 7;
  const bw = (width - gap * (n - 1)) / n;
  const peak = Math.max(10, ...values.flatMap((value) => value == null ? [] : [value]));
  const currentIndex = values.findIndex((_, i) => Math.abs(i - nowIndex) < 0.6);
  const currentValue = currentIndex >= 0 ? values[currentIndex] : null;

  return (
    <View>
      <Canvas style={{ width, height }}>
        {values.map((v, i) => {
          if (v == null) return null;
          const bh = Math.max(3, (v / peak) * (height - 18));
          const x = i * (bw + gap);
          const y = height - bh - 14;
          const current = Math.abs(i - nowIndex) < 0.6;
          return <RoundedRect key={i} x={x} y={y} width={bw} height={bh} r={4} color={current ? c.tint : c.well} />;
        })}
      </Canvas>
      {currentValue != null && currentIndex >= 0 ? (
        <Text
          style={[
            font('axisCurrent'),
            {
              position: 'absolute',
              top: 0,
              left: currentIndex * (bw + gap),
              width: bw,
              textAlign: 'center',
              color: c.ink,
            },
          ]}
        >
          {Math.round(currentValue)}%
        </Text>
      ) : null}
      <View style={styles.axis}>
        {labels.map((l, i) => (
          <Text key={l + i} style={[font(i === nowLabel ? 'axisCurrent' : 'axis'), { color: i === nowLabel ? c.ink : c.ink2 }]}>
            {l}
          </Text>
        ))}
      </View>
    </View>
  );
}

/* ---------------- 太阳路径弧 ---------------- */

export function SunArc({ progress, width, height }: { progress: number; width: number; height: number }) {
  const { c } = useTheme();
  const focused = useIsFocused();
  const inset = 24;
  const plotWidth = width - inset * 2;
  const plotHeight = height - 16;
  const points = useMemo(() => arcPoints(plotWidth, plotHeight), [plotWidth, plotHeight]);
  const { past, future, at } = useMemo(() => splitByProgress(points, progress), [points, progress]);
  const baseY = plotHeight - 14;

  return (
    <Canvas style={{ width, height }}>
      <Group transform={[{ translateX: inset }]}>
      <Path path={`M0 ${baseY}L${plotWidth} ${baseY}`} style="stroke" strokeWidth={1} color={c.hairline} />
      <Path path={smoothPath(past)} style="stroke" strokeWidth={stroke.chartLine} strokeCap="round" color={c.tint} />
      <Path path={smoothPath(future)} style="stroke" strokeWidth={stroke.chartLineFuture} strokeCap="round" color={c.ink3}><DashPathEffect intervals={[1, 5]} /></Path>
      <Circle cx={6} cy={baseY} r={4} color={c.ink3} style="stroke" strokeWidth={stroke.endPoint} />
      <Circle cx={plotWidth - 6} cy={baseY} r={4} color={c.ink3} style="stroke" strokeWidth={stroke.endPoint} />
      <NowMarker x={at[0]} y={at[1]} radius={30} active={focused} />
      </Group>
    </Canvas>
  );
}

/* ---------------- 风向盘 ---------------- */

export function Dial({
  size,
  direction,
  label,
  sublabel,
}: {
  size: number;
  direction: number;
  label: string;
  sublabel: string;
}) {
  const { c } = useTheme();
  const cx = size / 2;
  const r = cx - 8;

  const ticks = useMemo(() => {
    let d = '';
    for (let i = 0; i < 72; i++) {
      const a = ((i * 5 - 90) * Math.PI) / 180;
      const major = i % 9 === 0;
      const mid = i % 3 === 0;
      const len = major ? 8 : mid ? 6 : 3;
      d += `M${(cx + Math.cos(a) * r).toFixed(2)} ${(cx + Math.sin(a) * r).toFixed(2)}L${(
        cx +
        Math.cos(a) * (r - len)
      ).toFixed(2)} ${(cx + Math.sin(a) * (r - len)).toFixed(2)}`;
    }
    return d;
  }, [cx, r]);

  const arc = useMemo(() => {
    const a1 = ((direction - 90) * Math.PI) / 180;
    const rr = r - 10;
    return {
      path: `M${cx} ${cx - rr}A${rr} ${rr} 0 ${direction > 180 ? 1 : 0} 1 ${(cx + Math.cos(a1) * rr).toFixed(2)} ${(cx + Math.sin(a1) * rr).toFixed(2)}`,
      x: cx + Math.cos(a1) * rr,
      y: cx + Math.sin(a1) * rr,
    };
  }, [cx, r, direction]);

  return (
    <View style={{ alignItems: 'center' }}>
      <Canvas style={{ width: size, height: size }}>
        <Path path={ticks} style="stroke" strokeWidth={1} color={c.ink3} strokeCap="round" />
        <Path path={arc.path} style="stroke" strokeWidth={4} strokeCap="round" color={c.tint} />
        <Circle cx={arc.x} cy={arc.y} r={14} opacity={0.9}>
          <RadialGradient c={vec(arc.x, arc.y)} r={14} colors={[withAlpha(c.glow, 0.8), withAlpha(c.glow, 0)]} />
        </Circle>
        <Circle cx={arc.x} cy={arc.y} r={7} color={c.markerRing} />
        <Circle cx={arc.x} cy={arc.y} r={4} color={c.tint} />
      </Canvas>
      {/* 文字用 RN 渲染：Skia 的 Text 需要字体文件，系统字这里更合适 */}
      <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]} pointerEvents="none">
        <Text style={[font('panelTitle'), { color: c.ink }]}>{label}</Text>
        <Text style={[font('caption'), { color: c.ink2, marginTop: 2 }]}>{sublabel}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 7 },
});

export type { Point };

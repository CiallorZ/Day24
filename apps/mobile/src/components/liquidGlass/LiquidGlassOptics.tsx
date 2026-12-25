/**
 * Liquid Glass 光学层：Skia 画半透明材质、左上高光、内发光与边缘镜面。
 * 内容面板只合成、不采样背后像素；浮空 chrome 仍可在外层叠加 BlurView。
 */
import { memo } from 'react';
import { StyleSheet } from 'react-native';
import { Canvas, Circle, LinearGradient, RadialGradient, RoundedRect, vec } from '@shopify/react-native-skia';
import { stroke } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { withAlpha } from '@/lib/color';
import { specularRadius } from '@/lib/liquidGlassMotion';

export type LiquidGlassMaterial = 'regular' | 'clear';

export const LiquidGlassOptics = memo(function LiquidGlassOptics({
  width,
  height,
  radius,
  material = 'regular',
  tint,
  glow = 0,
  touchX = 0,
  touchY = 0,
}: {
  width: number;
  height: number;
  radius: number;
  material?: LiquidGlassMaterial;
  tint?: string;
  glow?: number;
  touchX?: number;
  touchY?: number;
}) {
  const { c, isDark } = useTheme();
  if (width <= 1 || height <= 1) return null;
  const r = Math.min(radius, width / 2, height / 2);
  const shorter = Math.min(width, height);
  const specR = specularRadius(shorter);
  const fill = material === 'clear' ? c.lgClear : c.lgRegular;
  const lift = c.lgInnerLift;
  const spec = c.lgSpecular;
  const shade = withAlpha(c.ink, isDark ? 0.18 : 0.06);

  return (
    <Canvas pointerEvents="none" style={[StyleSheet.absoluteFill, { width, height }]}>
      <RoundedRect x={0} y={0} width={width} height={height} r={r}>
        <LinearGradient
          start={vec(0, 0)}
          end={vec(width * 0.18, height)}
          colors={[lift, fill, shade]}
        />
      </RoundedRect>
      {tint ? (
        <RoundedRect x={0} y={0} width={width} height={height} r={r} color={tint} />
      ) : null}
      <Circle cx={specR * 0.42} cy={specR * 0.36} r={specR}>
        <RadialGradient
          c={vec(specR * 0.42, specR * 0.36)}
          r={specR}
          colors={[spec, withAlpha(c.markerRing, 0)]}
        />
      </Circle>
      {glow > 0.01 ? (
        <Circle cx={touchX} cy={touchY} r={specR}>
          <RadialGradient
            c={vec(touchX, touchY)}
            r={specR}
            colors={[withAlpha(c.markerRing, (isDark ? 0.28 : 0.46) * glow), withAlpha(c.markerRing, 0)]}
          />
        </Circle>
      ) : null}
      <RoundedRect
        x={stroke.rim}
        y={stroke.rim}
        width={Math.max(0, width - stroke.rim * 2)}
        height={Math.max(0, height - stroke.rim * 2)}
        r={Math.max(0, r - stroke.rim)}
        style="stroke"
        strokeWidth={stroke.rim}
        color={isDark ? c.rim : spec}
      />
    </Canvas>
  );
});

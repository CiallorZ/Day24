/**
 * Liquid Glass 光学层：Skia 画超薄面纱、对角镜面边缘、内斜面与轻微色散。
 * 内容面板只合成、不采样背后像素；浮空 chrome 仍可在外层叠加 BlurView。
 * Skia Canvas 的 BackdropFilter 只能模糊同一画布内容，因此这里不用不透明填充去“假装”折射。
 */
import { memo, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';
import {
  Canvas,
  Circle,
  Fill,
  LinearGradient,
  RadialGradient,
  RoundedRect,
  Shader,
  Skia,
  vec,
} from '@shopify/react-native-skia';
import { stroke } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { colorToRgb01, withAlpha } from '@/lib/color';
import { finiteOr, positiveSize, specularRadius } from '@/lib/liquidGlassMotion';
import { LIQUID_GLASS_SKSL } from './liquidGlassShader';

export type LiquidGlassMaterial = 'regular' | 'clear';

const glassEffect = Skia.RuntimeEffect.Make(LIQUID_GLASS_SKSL);

function veilBoostFor(material: LiquidGlassMaterial, sheet: boolean): number {
  if (sheet) return material === 'clear' ? 3.4 : 4.6;
  return material === 'clear' ? 1.15 : 1.85;
}

export const LiquidGlassOptics = memo(function LiquidGlassOptics({
  width,
  height,
  radius,
  material = 'regular',
  glow,
  touchX,
  touchY,
  sheet = false,
}: {
  width: number;
  height: number;
  radius: number;
  material?: LiquidGlassMaterial;
  glow?: SharedValue<number>;
  touchX?: SharedValue<number>;
  touchY?: SharedValue<number>;
  sheet?: boolean;
}) {
  const { c, isDark } = useTheme();
  const safeW = positiveSize(width, 0);
  const safeH = positiveSize(height, 0);
  const uniforms = useMemo(() => ({
    size: [safeW, safeH],
    radius: Math.max(0, finiteOr(radius, 0)),
    shine: isDark ? 0.72 : 1,
    dark: isDark ? 1 : 0,
    veilBoost: veilBoostFor(material, sheet),
    veilTint: colorToRgb01(isDark ? c.markerRing : c.markerRing),
    chromaWarm: colorToRgb01(c.glow),
    chromaCool: colorToRgb01(isDark ? c.ridge : c.mist),
  }), [c.glow, c.markerRing, c.mist, c.ridge, isDark, material, radius, safeH, safeW, sheet]);

  const r = Math.min(Math.max(0, finiteOr(radius, 0)), safeW / 2, safeH / 2);
  const shorter = Math.min(safeW, safeH);
  const specR = specularRadius(shorter);
  const glowX = useDerivedValue(() => touchX ? finiteOr(touchX.value, safeW * 0.5) : safeW * 0.5, [safeW, touchX]);
  const glowY = useDerivedValue(() => touchY ? finiteOr(touchY.value, safeH * 0.5) : safeH * 0.5, [safeH, touchY]);
  const glowCenter = useDerivedValue(() => vec(glowX.value, glowY.value), [glowX, glowY]);

  if (safeW <= 1 || safeH <= 1) return null;
  return (
    <Canvas pointerEvents="none" style={[StyleSheet.absoluteFill, { width: safeW, height: safeH }]}>
      {glassEffect ? (
        <Fill>
          <Shader source={glassEffect} uniforms={uniforms} />
        </Fill>
      ) : (
        <>
          <RoundedRect x={0} y={0} width={safeW} height={safeH} r={r} color={material === 'clear' ? c.lgClear : c.lgRegular} />
          <RoundedRect
            x={stroke.rim}
            y={stroke.rim}
            width={Math.max(0, safeW - stroke.rim * 2)}
            height={Math.max(0, safeH - stroke.rim * 2)}
            r={Math.max(0, r - stroke.rim)}
            style="stroke"
            strokeWidth={stroke.rim}
          >
            <LinearGradient
              start={vec(0, 0)}
              end={vec(safeW, safeH)}
              colors={[c.lgSpecular, withAlpha(c.markerRing, 0.08), c.lgSpecular]}
            />
          </RoundedRect>
        </>
      )}
      {glow ? (
        <Circle cx={glowX} cy={glowY} r={specR} opacity={glow}>
          <RadialGradient
            c={glowCenter}
            r={Math.max(1, specR)}
            colors={[withAlpha(c.lgAccent, isDark ? 0.22 : 0.28), withAlpha(c.lgAccent, 0)]}
          />
        </Circle>
      ) : null}
    </Canvas>
  );
});

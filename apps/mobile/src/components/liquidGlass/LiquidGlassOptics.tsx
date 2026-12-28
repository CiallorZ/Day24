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
  Fill,
  LinearGradient,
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

let glassEffect: ReturnType<typeof Skia.RuntimeEffect.Make> | undefined;

function getGlassEffect() {
  if (glassEffect === undefined) {
    glassEffect = Skia.RuntimeEffect.Make(LIQUID_GLASS_SKSL);
    if (!glassEffect) console.warn('玻璃着色器不可用，使用渐变边缘');
  }
  return glassEffect;
}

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
    shine: isDark ? 0.46 : 1,
    dark: isDark ? 1 : 0,
    veilBoost: veilBoostFor(material, sheet),
    veilTint: colorToRgb01(c.markerRing),
    chromaWarm: colorToRgb01(c.glow),
    chromaCool: colorToRgb01(isDark ? c.ridge : c.mist),
  }), [c.glow, c.markerRing, c.mist, c.ridge, isDark, material, radius, safeH, safeW, sheet]);

  const r = Math.min(Math.max(0, finiteOr(radius, 0)), safeW / 2, safeH / 2);
  const shorter = Math.min(safeW, safeH);
  const specR = specularRadius(shorter);
  // 光斑和镜面反射共用一遍绘制，触点在 UI 线程夹到玻璃边界。
  const lighting = useDerivedValue(() => ({
    ...uniforms,
    touch: [
      Math.max(0, Math.min(safeW, finiteOr(touchX?.value ?? safeW / 2, safeW / 2))),
      Math.max(0, Math.min(safeH, finiteOr(touchY?.value ?? safeH / 2, safeH / 2))),
      Math.max(0, Math.min(1, finiteOr(glow?.value ?? 0, 0))),
      specR,
    ],
  }));

  if (safeW <= 1 || safeH <= 1) return null;
  const effect = getGlassEffect();
  return (
    <Canvas pointerEvents="none" style={[StyleSheet.absoluteFill, { width: safeW, height: safeH }]}>
      {effect ? (
        <Fill>
          <Shader source={effect} uniforms={lighting} />
        </Fill>
      ) : (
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
      )}
    </Canvas>
  );
});

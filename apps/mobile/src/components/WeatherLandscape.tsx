import { memo } from 'react';
import { BlurMask, Canvas, Circle, Group, LinearGradient, Path, RadialGradient, Rect, vec } from '@shopify/react-native-skia';
import { useTheme } from '@/design/theme';
import { withAlpha } from '@/lib/color';
import type { WeatherScene } from '@/lib/weatherMotion';

type Layer = { scene: WeatherScene; width: number; height: number };

// 按景深错开山峰和谷底。整张山脊在滚动时随实况区域移动。
const ridges = [0, 1, 2].map(i => {
  let path = '';
  for (let x = 0; x <= 400; x += 2) {
    const t = x / 400;
    const crest = 15 * Math.sin(8 * t + i * 1.72) + 8 * Math.cos(17 * t + i)
      + 4 * Math.sin(33 * t - i) + 1.7 * Math.sin(78 * t + i * 4) + 0.7 * Math.sin(187 * t);
    const y = 42 + i * 21 + 18 * Math.sin(Math.PI * t) + crest;
    path += (x ? 'L' : 'M') + x + ' ' + y.toFixed(1);
  }
  return path + 'V168H0Z';
});

export const WeatherHorizon = memo(function WeatherHorizon({ width, isNight }: { width: number; isNight: boolean }) {
  const { c, isDark } = useTheme();
  const tint = isDark ? c.ink3 : isNight ? c.ink2 : c.ridge;
  return <Canvas style={{ width, height: 168 }} pointerEvents="none">
    <Group transform={[{ scaleX: width / 400 }]}>
      {ridges.map((path, i) => (
        <Path key={i} path={path}>
          <LinearGradient start={vec(0, 20 + i * 21)} end={vec(0, 98 + i * 33)}
            colors={[withAlpha(tint, (isDark ? 0.16 : isNight ? 0.20 : 0.46) + i * 0.03), withAlpha(tint, 0)]} />
          {i === 0 && <BlurMask blur={1.4} style="normal" />}
        </Path>
      ))}
    </Group>
  </Canvas>;
});

// 光晕、天体与月相合并到一个静态表面，只在主题或天气改变时重绘。
export const SkyLight = memo(function SkyLight({ scene, width, height }: Layer) {
  const { c, isDark } = useTheme();
  const { isNight, open, sky, veil } = scene;
  const lunar = isNight && open;
  const x = sky === 'broken' ? 131 : lunar ? 160 : 154;
  const y = sky === 'broken' ? 91 : 111;
  const light = lunar ? (isDark ? c.ink : c.markerRing) : isDark ? c.glow : c.cream;
  const halo = lunar ? (isDark ? c.ink2 : c.alertBlue) : veil ? c.haze : c.glow;
  const strength = lunar ? 0.33 : scene.glow * (isDark ? 0.63 : 0.91);
  return <Canvas style={{ width, height }} pointerEvents="none">
    <Group transform={[{ scale: width / 290 }]}>
      <Circle cx={x} cy={y} r={116}>
        <RadialGradient c={vec(x, y)} r={116} positions={[0, 0.29, 0.52, 0.78, 1]}
          colors={[1, 0.91, 0.39, 0.09, 0].map(a => withAlpha(halo, a * strength))}/>
      </Circle>
      {(open || veil) && <Group transform={[{ translateX: x }, { translateY: y }]} opacity={veil ? 0.39 : 1}>
        <Circle cx={0} cy={0} r={58}>
          <RadialGradient c={vec(0, 0)} r={58} colors={[light, withAlpha(light, lunar ? 0.13 : 0.58), withAlpha(light, 0)]} />
        </Circle>
        {lunar ? <Group>
          <Circle cx={0} cy={0} r={30} color={withAlpha(halo, 0.25)} />
          <Path path="M-13 -27 A30 30 0 1 0 28 11 A31 31 0 0 1 -13 -27Z" color={light} />
        </Group> : <Circle cx={0} cy={0} r={sky === 'broken' ? 33 : 38}>
          <LinearGradient start={vec(0, -36)} end={vec(0, 40)}
            colors={[c.markerRing, light, withAlpha(light, 0.65)]} />
        </Circle>}
      </Group>}
    </Group>
  </Canvas>;
});

// 云底以长短不齐的斜面叠成，光从上缘进入。雾层更平缓，贴近山脊。
const banks = [
  'M-20 139 Q10 127 39 119 T88 105 C103 102 106 88 119 88 Q136 88 143 79 C154 67 180 69 193 76 Q204 81 217 72 C244 49 274 72 326 32 V198 H-20Z',
  'M-25 114 Q12 129 44 134 Q82 142 122 126 C146 116 151 108 168 111 C198 114 195 91 225 95 Q246 99 262 87 T320 54 V208 H-25Z',
];
const fog = [
  'M-15 96 C60 87 100 115 163 101 S266 95 322 96 V165 H-15Z',
  'M-15 137 C44 119 104 136 164 135 S244 122 316 136 V207 H-15Z',
];

export const WeatherAir = memo(function WeatherAir({ scene, width, height, front }: Layer & { front: boolean }) {
  const { c, isDark } = useTheme();
  const { condition, sky, veil, wet } = scene;
  const grey = sky === 'storm' || condition === 'overcast';
  const wind = sky === 'wind' || sky === 'dust';
  const gold = condition === 'haze' || condition === 'dust';
  const tint = gold ? c.glow : isDark || grey ? c.ink2 : c.ridge;
  const shine = isDark ? c.ink : c.cream;
  const opacity = veil ? (isDark ? 0.57 : 0.6) : sky === 'broken' ? 0.68 : isDark ? 0.78 : grey ? 0.94 : 0.86;
  const path = (veil || wind ? fog : banks)[front ? 1 : 0]!;
  const lift = wet ? -38 : veil ? 14 : sky === 'broken' ? 14 : grey ? -13 : 0;
  return <Canvas style={{ width, height }} pointerEvents="none">
    <Group transform={[{ scale: width / 290 }, { translateY: lift }]} opacity={opacity}>
      <Path path={path}>
        <LinearGradient start={vec(129, front ? 112 : 84)} end={vec(144, front ? 203 : 175)}
          colors={[withAlpha(shine, 0.88), tint, withAlpha(tint, 0.48), withAlpha(tint, 0)]}
          positions={[0, 0.29, 0.57, 1]} />
        <BlurMask blur={veil ? 8 : front ? 2.4 : 4.8} style="normal" />
      </Path>
      {wind && <Path path={front ? 'M30 168 C104 121 161 202 267 127' : 'M20 111 C111 48 178 134 250 61'}
        style="stroke" strokeWidth={1.8} color={withAlpha(shine, 0.76)} />}
      <Rect x={0} y={0} width={290} height={240} blendMode="dstIn">
        <LinearGradient start={vec(0, 0)} end={vec(290, 0)} positions={[0, 0.14, 0.39, 0.72, 0.96, 1]}
          colors={[0, 0.1, 1, 1, 0.05, 0].map(a => withAlpha(tint, a))} />
      </Rect>
    </Group>
  </Canvas>;
});

export const LightBreak = memo(function LightBreak({ width, height }: Layer) {
  const { c, isDark } = useTheme();
  const flash = isDark ? c.ink : c.cream;
  return <Canvas style={{ width, height }} pointerEvents="none">
    <Circle cx={width * 0.6} cy={height * 0.34} r={height * 0.32}>
      <RadialGradient c={vec(width * 0.6, height * 0.34)} r={height * 0.32} colors={[flash, withAlpha(flash, 0)]} />
    </Circle>
  </Canvas>;
});

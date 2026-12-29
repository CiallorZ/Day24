import { memo } from 'react';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';
import { weatherParticles } from '@day24/core';
import { useTheme } from '@/design/theme';
import { SCENE_HEIGHT, SCENE_WIDTH, type WeatherScene } from '@/lib/weatherMotion';

const viewBox = `0 0 ${SCENE_WIDTH} ${SCENE_HEIGHT}`;

type LayerProps = { scene: WeatherScene; width: number; height: number };

// 把细粒合在一条路径里，保持相对位置固定，避免低亮度下逐帧闪烁。
function specks(count: number, seed: number) {
  return weatherParticles(count, seed).map(p => {
    const x = 2 * p.x - 1;
    const y = (2 * p.y - 1) * Math.sqrt(1 - x * x);
    return `M${(145 + 115 * x).toFixed(1)} ${(114 + 88 * y).toFixed(1)}h${p.size.toFixed(1)}`;
  }).join('');
}

const glints = specks(19, 24);
const starlight = specks(16, 315);
const dust = specks(88, 731);

function SoftLight({ id, color }: { id: string; color: string }) {
  return (
    <RadialGradient id={id}>
      <Stop offset="0" stopColor={color} />
      <Stop offset="0.46" stopColor={color} stopOpacity={0.53} />
      <Stop offset="0.78" stopColor={color} stopOpacity={0.12} />
      <Stop offset="1" stopColor={color} stopOpacity={0} />
    </RadialGradient>
  );
}

// 光源和远处的散射光共用一张静态图层。月面保留背光侧，避免用背景色挖空。
export const SkyLight = memo(function SkyLight({ scene, width, height }: LayerProps) {
  const { c, isDark } = useTheme();
  const { isNight, sky, open, veil } = scene;
  const cool = isNight || scene.wet || sky === 'cloud' || sky === 'fog' || sky === 'wind';
  const light = isDark ? c.ink : cool ? c.markerRing : c.cream;
  const halo = cool ? (isDark ? c.ink2 : c.ridge) : c.glow;
  const x = sky === 'broken' ? 119 : 157;
  const y = sky === 'broken' ? 81 : 100;
  const radius = isNight ? 24 : sky === 'clear' ? 36 : 28;
  return (
    <Svg width={width} height={height} viewBox={viewBox}>
      <Defs>
        <SoftLight id="air" color={cool ? (isDark ? c.mist : c.ink2) : c.tint} />
        <SoftLight id="horizon" color={light} />
        <RadialGradient id="aureole">
          <Stop offset="0" stopColor={light} />
          <Stop offset="0.24" stopColor={halo} stopOpacity={0.98} />
          <Stop offset="0.36" stopColor={halo} stopOpacity={0.58} />
          <Stop offset="0.64" stopColor={halo} stopOpacity={0.16} />
          <Stop offset="1" stopColor={halo} stopOpacity={0} />
        </RadialGradient>
        <RadialGradient id="goldenHour">
          <Stop offset="0" stopColor={c.markerRing} />
          <Stop offset="0.51" stopColor={isDark ? c.glow : c.cream} stopOpacity={0.96} />
          <Stop offset="0.77" stopColor={c.glow} stopOpacity={0.82} />
          <Stop offset="1" stopColor={c.glow} stopOpacity={0} />
        </RadialGradient>
        <SoftLight id="sunCore" color={c.markerRing} />
        <LinearGradient id="disc" x1="6%" y1="85%" x2="86%" y2="16%">
          <Stop offset="0" stopColor={c.markerRing} />
          <Stop offset="0.43" stopColor={light} stopOpacity={0.91} />
          <Stop offset="1" stopColor={halo} stopOpacity={0.12} />
        </LinearGradient>
      </Defs>
      <Ellipse cx={145} cy={108} rx={142} ry={108} fill="url(#air)" opacity={isNight ? 0.38 : 0.17} />
      <Ellipse cx={145} cy={154} rx={142} ry={49} fill="url(#horizon)" opacity={isDark ? 0.11 : 0.73} />
      <Ellipse cx={x} cy={y} rx={109} ry={93} fill="url(#aureole)" opacity={open ? 1 : scene.wet ? 0.38 : 0.68} />
      {open || veil ? (
        <G opacity={open ? 1 : sky === 'fog' ? 0.28 : 0.55}>
          <Circle cx={x} cy={y} r={radius} fill={isNight ? 'url(#disc)' : 'url(#goldenHour)'} />
          {isNight ? (
            <Path x={x} y={y} d="M-9 -22A24 24 0 1 0 21 11C-5 16 -16 -4 -9 -22Z" fill={c.markerRing} opacity={0.72} />
          ) : (
            <Ellipse cx={x - 4} cy={y - 8} rx={radius * 0.94} ry={radius * 0.76} fill="url(#sunCore)" opacity={0.72} />
          )}
        </G>
      ) : null}
    </Svg>
  );
});

// 在静态纹理中叠加渐隐的水汽和受光面。云顶留出透光处，雨层和雪层的重心不同。
function CloudBank({ scene }: Pick<LayerProps, 'scene'>) {
  const { c, isDark } = useTheme();
  const { sky, isNight, condition, wet, precipitation } = scene;
  const snow = precipitation === 'snow' || precipitation === 'sleet';
  const storm = sky === 'storm';
  const dense = storm || condition === 'overcast';
  const thin = sky === 'broken' || condition === 'drizzle';
  const light = isNight ? (isDark ? c.ink2 : c.mist) : isDark ? c.ink : c.markerRing;
  const shade = isDark ? c.ink3 : storm ? c.ink2 : c.ridge;
  const core = isDark ? c.ink2 : dense || wet ? c.ridge : c.mist;
  const crown = thin ? 183 : storm ? 127 : 155;
  const lift = thin ? 14 : dense ? 4 : 0;
  return (
    <G y={sky === 'broken' ? 42 : wet ? -5 : 15}>
      <Defs>
        <SoftLight id="drift" color={shade} />
        <SoftLight id="silver" color={light} />
        <LinearGradient id="rim" x2="0%" y2="100%">
          <Stop offset="0" stopColor={light} stopOpacity={0.31} />
          <Stop offset="0.7" stopColor={light} stopOpacity={0} />
        </LinearGradient>
        <RadialGradient id="vaporBank">
          <Stop offset="0" stopColor={core} />
          <Stop offset="0.48" stopColor={core} stopOpacity={0.86} />
          <Stop offset="0.76" stopColor={core} stopOpacity={0.35} />
          <Stop offset="1" stopColor={core} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Ellipse cx={144} cy={99} rx={141} ry={dense ? 66 : 48} fill="url(#drift)" opacity={thin ? 0.44 : 0.72} />
      <Ellipse cx={crown} cy={81 + lift} rx={dense ? 93 : 71} ry={storm ? 57 : 42} fill="url(#vaporBank)" />
      <Ellipse cx={crown - 8} cy={61 + lift} rx={58} ry={snow ? 40 : 26} fill="url(#silver)" opacity={dense ? 0.36 : 0.68} />
      <Path x={crown} y={lift} d="M-66 92C-38 87 -32 60 -6 59S23 80 62 82L60 111H-66Z" fill="url(#rim)" />
      <Ellipse cx={95} cy={98 + lift} rx={70} ry={dense ? 40 : 30} fill="url(#vaporBank)" />
      <Ellipse cx={85} cy={87 + lift} rx={49} ry={20} fill="url(#silver)" opacity={dense ? 0.28 : 0.58} />
      <Ellipse cx={207} cy={102} rx={78} ry={dense ? 46 : 28} fill="url(#vaporBank)" />
      <Ellipse cx={150} cy={116} rx={132} ry={snow ? 28 : 35} fill="url(#drift)" opacity={dense ? 0.92 : snow ? 0.35 : 0.62} />
      <Ellipse cx={121} cy={124} rx={114} ry={snow ? 23 : 13} fill="url(#silver)" opacity={snow ? 0.66 : 0.32} />
    </G>
  );
}

// 靠近地平线的水汽在前景穿过山谷，风和沙尘沿同一方向掠过。
export const WeatherAir = memo(function WeatherAir({ scene, width, height, front }: LayerProps & { front: boolean }) {
  const { c, isDark } = useTheme();
  const { sky, open, isNight, veil } = scene;
  const windy = sky === 'wind' || sky === 'dust';
  const cloud = sky === 'cloud' || sky === 'storm' || sky === 'broken';
  const warm = sky === 'dust' || sky === 'haze';
  const light = warm ? c.glow : isDark ? c.ink2 : c.markerRing;
  const shade = warm ? c.tint : isDark ? c.ink3 : c.ink2;
  const highlight = isDark || isNight ? c.markerRing : c.cream;
  return (
    <Svg width={width} height={height} viewBox={viewBox}>
      <Defs>
        <SoftLight id="vapor" color={light} />
        <SoftLight id="shadow" color={shade} />
        <LinearGradient id="stream">
          <Stop offset="0" stopColor={light} stopOpacity={0} />
          <Stop offset="0.38" stopColor={shade} stopOpacity={0.72} />
          <Stop offset="0.68" stopColor={light} />
          <Stop offset="1" stopColor={light} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      {!front && cloud ? <CloudBank scene={scene} /> : null}
      {front ? (
        <G opacity={veil ? 0.86 : scene.wet ? 0.24 : isDark ? 0.34 : 0.56}>
          <Ellipse cx={109} cy={167} rx={104} ry={veil ? 26 : 11} fill="url(#vapor)" />
          <Ellipse cx={177} cy={186} rx={108} ry={veil ? 16 : 8} fill="url(#vapor)" />
          <Ellipse cx={161} cy={149} rx={115} ry={veil ? 16 : 14} fill="url(#shadow)" opacity={0.42} />
          {cloud ? (
            <G y={scene.wet ? -26 : 13}>
              <Ellipse cx={88} cy={126} rx={72} ry={17} fill="url(#shadow)" opacity={0.74} />
              <Ellipse cx={99} cy={119} rx={46} ry={13} fill="url(#vapor)" />
              <Ellipse cx={62} cy={124} rx={28} ry={9} fill="url(#vapor)" />
            </G>
          ) : null}
        </G>
      ) : (
        <G opacity={veil ? 0.84 : scene.wet ? 0.17 : isDark ? 0.3 : 0.54}>
          <Ellipse cx={115} cy={veil ? 86 : 121} rx={111} ry={veil ? 38 : 9} fill="url(#vapor)" />
          <Ellipse cx={176} cy={veil ? 119 : 134} rx={109} ry={veil ? 30 : 7} fill="url(#shadow)" opacity={0.63} />
          <Ellipse cx={168} cy={138} rx={110} ry={veil ? 24 : 7} fill="url(#vapor)" />
        </G>
      )}
      {sky === 'clear' && !isNight ? (
        <G opacity={front ? 0.52 : 0.32}>
          <Ellipse cx={front ? 93 : 173} cy={front ? 127 : 66} rx={88} ry={6} fill="url(#vapor)" />
          <Ellipse cx={front ? 183 : 92} cy={front ? 130 : 85} rx={80} ry={4} fill="url(#vapor)" />
        </G>
      ) : null}
      {windy || sky === 'haze' ? (
        <G y={front ? 48 : 0} opacity={sky === 'haze' ? 0.2 : 0.52}>
          <Path fill="url(#stream)" d={sky === 'haze'
            ? 'M31 57Q120 53 246 58Q165 61 31 57M57 79Q145 76 269 81Q161 82 57 79'
            : 'M12 89C95 36 136 103 278 51C143 108 91 41 12 89M39 101C118 57 156 119 261 76C156 123 116 61 39 101'} />
          {windy ? <Ellipse cx={152} cy={79} rx={117} ry={11} fill="url(#vapor)" opacity={0.54} /> : null}
          {sky === 'dust' ? <Path y={front ? -42 : 0} d={dust} fill="none" stroke={front ? c.tint : c.glow} strokeWidth={front ? 1.5 : 1.1} strokeLinecap="round" opacity={0.75} /> : null}
        </G>
      ) : null}
      {open && (isNight || front) ? (
        <Path d={front ? glints : starlight} fill="none" stroke={highlight} strokeLinecap="round" opacity={isNight ? 0.84 : 0.38} strokeWidth={isNight ? (front ? 2 : 1.3) : 1.4} />
      ) : null}
    </Svg>
  );
});

// 横贯首屏的远近山脊共享背景的雾色，随实况一起滚动。下缘逐层消融在留白里。
export const WeatherHorizon = memo(function WeatherHorizon({ width, isNight }: { width: number; isNight: boolean }) {
  const { c, isDark } = useTheme();
  const ridge = isDark ? c.ink3 : c.ridge;
  const light = isDark || isNight ? c.mist : c.cream;
  return (
    <Svg width={width} height={156} viewBox="0 0 400 156" preserveAspectRatio="none">
      <Defs>
        <LinearGradient id="far" x2="0%" y2="100%">
          <Stop offset="0" stopColor={ridge} stopOpacity={isDark ? 0.42 : 0.5} />
          <Stop offset="0.82" stopColor={ridge} stopOpacity={0.04} />
          <Stop offset="1" stopColor={ridge} stopOpacity={0} />
        </LinearGradient>
        <SoftLight id="valleyMist" color={light} />
      </Defs>
      <Path fill="url(#far)" opacity={0.64} d="M0 62Q30 39 58 47T101 53C134 45 136 39 166 51S211 58 236 43Q252 34 270 36C294 37 302 19 330 24S370 49 400 34V121H0Z" />
      <Ellipse cx={279} cy={66} rx={158} ry={34} fill="url(#valleyMist)" opacity={0.78} />
      <Path fill="url(#far)" opacity={0.82} d="M0 82C50 76 63 47 109 58S170 89 222 73C260 62 261 53 296 55S359 31 400 51V151H0Z" />
      <Path fill="url(#far)" d="M0 107C51 96 65 77 113 82S164 107 231 93C266 87 282 71 315 74S367 95 400 80V156H0Z" />
    </Svg>
  );
});

export const LightBreak = memo(function LightBreak({ scene, width, height }: LayerProps) {
  const { c, isDark } = useTheme();
  if (scene.open) {
    const light = scene.isNight || isDark ? c.markerRing : c.cream;
    return (
      <Svg width={width} height={height} viewBox={viewBox}>
        <Defs>
          <SoftLight id="flare" color={light} />
        </Defs>
        <G x={scene.sky === 'broken' ? 119 : 157} y={scene.sky === 'broken' ? 81 : 100}>
          <Ellipse rx={97} ry={17} cx={-3} cy={6} fill="url(#flare)" opacity={0.54} />
          <Ellipse rx={44} ry={79} cx={-22} cy={43} fill="url(#flare)" opacity={scene.isNight ? 0.15 : 0.38} />
          <Ellipse rx={61} ry={55} cx={0} cy={0} fill="url(#flare)" opacity={scene.isNight ? 0.32 : 0.88} />
        </G>
      </Svg>
    );
  }
  if (scene.condition !== 'thunder') {
    return (
      <Svg width={width} height={height} viewBox={viewBox}>
        <Defs><SoftLight id="silverLight" color={scene.isNight ? c.alertBlue : c.markerRing} /></Defs>
        <Ellipse cx={159} cy={87} rx={80} ry={52} fill="url(#silverLight)" opacity={0.52} />
        <Ellipse cx={145} cy={136} rx={114} ry={21} fill="url(#silverLight)" />
      </Svg>
    );
  }
  return (
    <Svg width={width} height={height} viewBox={viewBox}>
      <Defs><SoftLight id="flash" color={c.markerRing} /></Defs>
      <Ellipse cx={163} cy={91} rx={106} ry={68} fill="url(#flash)" />
      <Ellipse cx={146} cy={127} rx={28} ry={62} fill="url(#flash)" opacity={0.56} />
      <Path d="M181 68l-5 13 -8 4 -1 9 -6 4 2 6 -12 13 -4 11 -11 7 -3 8 -9 10 3 6 -7 8M152 117l9 5 3 9 6 4 5 11M167 95l-12 3 -5 7 -10 3"
        fill="none" stroke={c.markerRing} strokeOpacity={0.56} strokeWidth={1.35} strokeLinejoin="round" />
    </Svg>
  );
});

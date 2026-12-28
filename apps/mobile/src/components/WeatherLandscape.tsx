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

const grain = specks(640, 716);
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
  const cool = isNight || scene.wet || sky === 'cloud' || sky === 'fog';
  const light = isDark ? c.ink : cool ? c.markerRing : c.cream;
  const halo = cool ? (isDark ? c.ink2 : c.ridge) : c.glow;
  const x = sky === 'broken' ? 113 : 147;
  const y = sky === 'broken' ? 81 : 93;
  const radius = isNight ? 25 : sky === 'clear' ? 34 : 27;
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
        <LinearGradient id="goldenHour" x1="40%" y1="0%" x2="50%" y2="100%">
          <Stop offset="0" stopColor={c.markerRing} />
          <Stop offset="0.45" stopColor={isDark ? c.glow : c.cream} />
          <Stop offset="1" stopColor={c.glow} />
        </LinearGradient>
        <RadialGradient id="disc">
          <Stop offset="0" stopColor={light} />
          <Stop offset="0.78" stopColor={light} stopOpacity={0.99} />
          <Stop offset="0.92" stopColor={isNight ? c.ink3 : c.glow} stopOpacity={0.92} />
          <Stop offset="1" stopColor={halo} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Ellipse cx={145} cy={108} rx={142} ry={108} fill="url(#air)" opacity={isNight ? 0.68 : 0.34} />
      <Ellipse cx={145} cy={154} rx={142} ry={49} fill="url(#horizon)" opacity={isDark ? 0.11 : 0.73} />
      <Ellipse cx={x} cy={y} rx={109} ry={93} fill="url(#aureole)" opacity={open ? 1 : 0.6} />
      {open || veil ? (
        <G opacity={open ? 1 : sky === 'fog' ? 0.28 : 0.55}>
          <Circle cx={x} cy={y} r={radius} fill={isNight ? 'url(#disc)' : 'url(#goldenHour)'} />
          {isNight ? (
            <G x={x} y={y}>
              <Path d="M-7 -19 A20.3 20.3 0 0 1 10 17.6 C-3 13 -13 -6 -7 -19" fill={isDark ? c.mist : c.ink2} opacity={0.72} />
              <Path d="M-16 -5l3 -2 4 2 -1 4 -4 1ZM-9 8l3 -3 6 5 -2 3 -5 -1Z" fill={c.ink2} opacity={0.2} />
            </G>
          ) : null}
        </G>
      ) : null}
    </Svg>
  );
});

// 让云顶受光，向下逐步透出水汽。前后两排云用不同轮廓和明度，避免阴天出现一整块黑影。
function CloudBank({ scene }: Pick<LayerProps, 'scene'>) {
  const { c, isDark } = useTheme();
  const { sky, isNight, condition, wet } = scene;
  const storm = sky === 'storm';
  const dense = storm || condition === 'overcast';
  const light = isNight ? c.mist : isDark ? c.ink : c.cream;
  const top = isNight ? (isDark ? c.ink2 : c.mist) : light;
  const body = isDark ? c.ink3 : dense || wet ? c.ink3 : c.mist;
  const base = isDark ? c.ridge : storm ? c.ink : c.ink2;
  const edge = isDark ? c.alertBlue : c.markerRing;
  return (
    <G y={sky === 'broken' ? 42 : wet ? -8 : 6}>
      <Defs>
        <SoftLight id="drift" color={body} />
        <SoftLight id="silver" color={edge} />
        <LinearGradient id="bank" x1="45%" y1="0%" x2="53%" y2="100%">
          <Stop offset="0" stopColor={top} stopOpacity={0.96} />
          <Stop offset="0.43" stopColor={body} stopOpacity={0.96} />
          <Stop offset="0.74" stopColor={base} stopOpacity={dense ? 0.9 : 0.56} />
          <Stop offset="1" stopColor={body} stopOpacity={0} />
        </LinearGradient>
        <LinearGradient id="cloudLip" x2="0%" y2="100%">
          <Stop offset="0" stopColor={top} />
          <Stop offset="0.26" stopColor={body} stopOpacity={0.88} />
          <Stop offset="1" stopColor={base} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Ellipse cx={151} cy={91} rx={138} ry={63} fill="url(#drift)" opacity={0.8} />
      <Ellipse cx={125} cy={64} rx={82} ry={38} fill="url(#silver)" opacity={0.62} />
      <Path fill="url(#bank)" d="M40 114 Q38 100 57 96 Q61 85 83 86 C88 71 99 67 115 68 Q126 61 132 62 C143 37 176 35 190 56 C201 54 211 62 214 71 Q235 71 239 91 Q256 91 269 106 Q241 128 194 128 L76 128 Q50 127 40 114Z" />
      <Path fill="url(#cloudLip)" opacity={0.78} d="M76 98 Q97 80 119 86 C129 69 147 67 161 77 Q182 75 187 91 Q204 87 227 104 L193 115 L95 116Z" />
      <Path fill="url(#cloudLip)" d="M13 118 Q30 109 48 109 Q58 96 75 99 C85 83 109 84 120 100 Q136 96 150 111 L189 122 L42 132Z" />
      <Ellipse cx={167} cy={114} rx={116} ry={17} fill="url(#drift)" />
      <Ellipse cx={99} cy={116} rx={86} ry={6} fill="url(#silver)" opacity={0.64} />
      <Ellipse cx={211} cy={108} rx={69} ry={6} fill="url(#silver)" opacity={0.46} />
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
        <G opacity={veil ? 0.9 : isDark ? 0.36 : 0.73}>
          <Ellipse cx={109} cy={167} rx={104} ry={veil ? 26 : 11} fill="url(#vapor)" />
          <Ellipse cx={177} cy={186} rx={108} ry={veil ? 16 : 8} fill="url(#vapor)" />
          <Ellipse cx={161} cy={144} rx={115} ry={veil ? 16 : 6} fill="url(#shadow)" opacity={0.42} />
          {cloud ? (
            <G y={scene.wet ? -26 : 13}>
              <Ellipse cx={88} cy={126} rx={72} ry={17} fill="url(#shadow)" opacity={0.74} />
              <Ellipse cx={99} cy={119} rx={46} ry={13} fill="url(#vapor)" />
              <Ellipse cx={62} cy={124} rx={28} ry={9} fill="url(#vapor)" />
            </G>
          ) : null}
        </G>
      ) : (
        <G opacity={veil ? 0.84 : isDark ? 0.32 : 0.58}>
          <Ellipse cx={115} cy={veil ? 86 : 121} rx={111} ry={veil ? 38 : 9} fill="url(#vapor)" />
          <Ellipse cx={176} cy={veil ? 119 : 134} rx={109} ry={veil ? 30 : 7} fill="url(#shadow)" opacity={0.63} />
          <Ellipse cx={168} cy={138} rx={110} ry={veil ? 24 : 7} fill="url(#vapor)" />
        </G>
      )}
      {sky === 'clear' && !isNight ? (
        <G opacity={front ? 0.72 : 0.44}>
          <Path fill="url(#stream)" d={front
            ? 'M46 117Q84 112 126 117Q173 122 230 114Q164 125 119 120Z M113 126Q184 119 265 128Q187 124 113 126'
            : 'M19 76Q68 62 154 75Q74 69 19 76 M132 86Q192 72 254 83Q189 78 132 86'} />
        </G>
      ) : null}
      {windy || sky === 'haze' ? (
        <G y={front ? 48 : 0} opacity={sky === 'haze' ? 0.39 : 0.92}>
          <Path fill="url(#stream)" d={sky === 'haze'
            ? 'M31 57Q120 53 246 58Q165 61 31 57M57 79Q145 76 269 81Q161 82 57 79'
            : 'M13 89C95 35 136 103 278 51C146 111 88 43 13 89M33 94C118 44 151 119 272 64C148 124 108 52 33 94M44 59Q92 43 163 61Q98 48 44 59'} />
          {sky === 'dust' ? <Path y={front ? -42 : 0} d={dust} fill="none" stroke={front ? c.tint : c.glow} strokeWidth={front ? 2 : 1.4} strokeLinecap="round" opacity={0.75} /> : null}
        </G>
      ) : null}
      {open && (isNight || front) ? (
        <Path d={front ? glints : starlight} fill="none" stroke={highlight} strokeLinecap="round" strokeWidth={isNight ? (front ? 2 : 1.3) : 1.4} />
      ) : null}
    </Svg>
  );
});

export const Valley = memo(function Valley({ scene, width, height }: LayerProps) {
  const { c, isDark } = useTheme();
  const { isNight, veil, open, sky } = scene;
  const ridge = sky === 'dust' ? c.tint : isDark ? c.ink2 : c.alertBlue;
  const light = isNight || scene.wet ? c.markerRing : c.glow;
  return (
    <Svg width={width} height={height} viewBox={viewBox}>
      <Defs>
        <LinearGradient id="ridge" x2="0%" y2="100%">
          <Stop offset="0" stopColor={ridge} stopOpacity={isDark ? 0.62 : 0.74} />
          <Stop offset="0.62" stopColor={ridge} stopOpacity={0.32} />
          <Stop offset="1" stopColor={ridge} stopOpacity={0} />
        </LinearGradient>
        <SoftLight id="water" color={light} />
        <SoftLight id="valleyMist" color={isDark ? c.mist : c.markerRing} />
      </Defs>
      <G opacity={veil ? 0.5 : isNight ? 0.95 : 0.84} fill="url(#ridge)">
        <Path opacity={0.6} d="M8 187L53 166 71 161 83 155 94 156 119 138 127 140 133 137 151 150 158 149 175 157 200 154 225 166 243 169 282 187V194H8Z" />
        <Path opacity={0.86} d="M49 198L100 177 122 173 146 163 150 164 180 145 187 146 204 135 210 136 216 132 227 143 232 144 246 161 257 166 282 196V202H49Z" />
        <Path d="M8 210Q31 186 55 181L73 173 89 170 101 173 115 179 125 179Q146 190 187 195L219 212H8Z" />
        <Path opacity={0.88} d="M119 216L157 199 175 197 195 190 208 188 230 176 240 175 255 181 280 207V216Z" />
      </G>
      <Ellipse cx={147} cy={179} rx={124} ry={20} fill="url(#valleyMist)" opacity={0.54} />
      <Path d="M74 205Q123 194 148 199T231 201M100 211Q127 207 162 210T204 210" stroke={ridge} strokeWidth={1.2} opacity={0.21} fill="none" />
      {open ? (
        <G x={sky === 'broken' ? -28 : 0}>
          <Ellipse cx={147} cy={201} rx={82} ry={19} fill="url(#water)" opacity={isDark ? 0.23 : 0.5} />
          <Path d="M135 189h21m-14 3h23m-39 3h12m4 0h13m-24 4h18m5 2h10m-24 2h15m-22 5h8m4 0h6m-3 4h10"
            stroke={c.markerRing} strokeWidth={1.35} strokeLinecap="round" opacity={isDark ? 0.52 : 0.92} />
        </G>
      ) : null}
      <Path d={grain} fill="none" stroke={isDark ? c.ink : c.ink2} strokeWidth={0.9} strokeLinecap="round" opacity={isDark ? 0.11 : 0.13} />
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
          <LinearGradient id="rays" x2="0%" y2="100%">
            <Stop offset="0" stopColor={light} stopOpacity={0} />
            <Stop offset="0.38" stopColor={light} stopOpacity={scene.isNight ? 0.18 : 0.46} />
            <Stop offset="1" stopColor={light} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <G x={scene.sky === 'broken' ? 113 : 147} y={scene.sky === 'broken' ? 81 : 93}>
          <Path d="M-16 0L-117 120H-78L-8 0M-4 0L-64 120H-56L0 0M4 0L-37 120H15L14 0" fill="url(#rays)" />
          <Ellipse rx={111} ry={6} cx={0} cy={1} fill="url(#flare)" />
          <Ellipse rx={61} ry={55} cx={0} cy={0} fill="url(#flare)" opacity={scene.isNight ? 0.32 : 0.88} />
          <Circle cx={43} cy={51} r={14} fill="url(#flare)" opacity={0.66} />
          <Circle cx={59} cy={70} r={5} fill="url(#flare)" />
        </G>
      </Svg>
    );
  }
  if (scene.condition !== 'thunder') {
    return (
      <Svg width={width} height={height} viewBox={viewBox}>
        <Defs><SoftLight id="silverLight" color={scene.isNight ? c.alertBlue : c.markerRing} /></Defs>
        <Ellipse cx={159} cy={87} rx={80} ry={52} fill="url(#silverLight)" opacity={0.68} />
        <Ellipse cx={145} cy={136} rx={114} ry={13} fill="url(#silverLight)" />
      </Svg>
    );
  }
  return (
    <Svg width={width} height={height} viewBox={viewBox}>
      <Defs><SoftLight id="flash" color={c.markerRing} /></Defs>
      <Ellipse cx={163} cy={91} rx={79} ry={56} fill="url(#flash)" />
      <Path d="M181 68l-5 13 -8 4 -1 9 -6 4 2 6 -12 13 -4 11 -11 7 -3 8 -9 10 3 6 -7 8M152 117l9 5 3 9 6 4 5 11M167 95l-12 3 -5 7 -10 3"
        fill="none" stroke={c.markerRing} strokeWidth={1.55} strokeLinejoin="round" />
    </Svg>
  );
});

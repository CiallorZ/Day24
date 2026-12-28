/**
 * 图标：裸线稿、2pt 描边、currentColor。
 * 与 prototype/index.html 里的 path 数据同源 —— 原型与 App 视觉必须一致。
 */
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import type { WeatherCode } from '@day24/contract';

type Props = { size?: number; color: string; strokeWidth?: number };

const paths = {
  warning: () => <Path d="M10.4 4.1a1.85 1.85 0 0 1 3.2 0l8.2 14.1A1.85 1.85 0 0 1 20.2 21H3.8a1.85 1.85 0 0 1-1.6-2.8ZM12 9v5m0 3v.2" />,
  shirt: () => <Path d="M8.5 3.5 3 6 1.7 11 6 12.5V21h12v-8.5l4.3-1.5L21 6l-5.5-2.5a3.5 3.5 0 0 1-7 0ZM6 12.5V10m12 2.5V10" />,
  activity: () => <>
    <Circle cx={15.8} cy={4.1} r={1.9} />
    <Path d="m5.5 10 3-3.2 4.7.8 3.1 4.2 4.2.3M13 8l-3.2 5.2 4.9 2.7 1.2 5.2M9 16l-2.4 3.7H2.8" />
  </>,
  car: () => <Path d="m4 11 2.1-5h11.8l2.1 5 1.2 2v5H2.8v-5L4 11Zm0 0h16M3.7 10 2 9.5M20.3 10l1.7-.5M6 14.5h2m8 0h2M5 18v2m14-2v2" />,
  hanger: () => <Path d="M9.5 7.1a2.5 2.5 0 1 1 3.7 2.2c-.9.5-1.2.9-1.2 2L2.7 17a1.2 1.2 0 0 0 .7 2.2h17.2a1.2 1.2 0 0 0 .7-2.2L12 11.3" />,
  sun: (_p: Props) => (
    <>
      <Circle cx={12} cy={12} r={4.2} />
      <Path d="M12 2.6v2.2M12 19.2v2.2M2.6 12h2.2M19.2 12h2.2M5.4 5.4l1.6 1.6M17 17l1.6 1.6M18.6 5.4L17 7M7 17l-1.6 1.6" />
    </>
  ),
  moon: () => <Path d="M20 14.4A8.4 8.4 0 0 1 9.6 4a8.4 8.4 0 1 0 10.4 10.4z" />,
  cloud: () => <Path d="M7.4 18h9.1a3.5 3.5 0 0 0 .3-6.99A5.4 5.4 0 0 0 6.9 10.6a3.7 3.7 0 0 0 .5 7.4z" />,
  'cloud-sun': () => (
    <>
      <Circle cx={8} cy={7.4} r={2.6} />
      <Path d="M8 2.4v1.4M2.9 7.4h1.4M3.9 3.3l1 1M12.1 3.3l-1 1" />
      <Path d="M10 20h7.3a3.1 3.1 0 0 0 .3-6.2A4.8 4.8 0 0 0 8.9 13a3.4 3.4 0 0 0 1.1 6.9z" />
    </>
  ),
  thunder: () => (
    <>
      <Path d="M7.4 16.4h9.1a3.4 3.4 0 0 0 .3-6.8A5.3 5.3 0 0 0 6.9 9.1a3.6 3.6 0 0 0 .5 7.3z" />
      <Path d="M13 13.6l-2.6 4.2h3l-1.6 3.4" />
    </>
  ),
  rain: () => (
    <>
      <Path d="M7.4 15h9.1a3.4 3.4 0 0 0 .3-6.8A5.3 5.3 0 0 0 6.9 7.7a3.6 3.6 0 0 0 .5 7.3z" />
      <Path d="M9 18.2l-.8 2.4M12.6 18.2l-.8 2.4M16.2 18.2l-.8 2.4" />
    </>
  ),
  drizzle: () => (
    <>
      <Path d="M7.4 15h9.1a3.4 3.4 0 0 0 .3-6.8A5.3 5.3 0 0 0 6.9 7.7a3.6 3.6 0 0 0 .5 7.3z" />
      <Path d="M10 18.4v1.4M14 18.4v1.4" />
    </>
  ),
  snow: () => (
    <>
      <Path d="M7.4 14.4h9.1a3.4 3.4 0 0 0 .3-6.8A5.3 5.3 0 0 0 6.9 7.1a3.6 3.6 0 0 0 .5 7.3z" />
      <Path d="M9.4 18.6v2M8.6 19.2l1.6.8M10.2 19.2l-1.6.8M15 18.6v2M14.2 19.2l1.6.8M15.8 19.2l-1.6.8" />
    </>
  ),
  fog: () => <Path d="M4 9.4h11.6a3.2 3.2 0 0 0 0-4.4M4 14h14M6.4 18.6h11.2" />,
  wind: () => <Path d="M3 8.6h10.2a2.6 2.6 0 1 0-2.6-2.6M3 12.6h13.4a2.6 2.6 0 1 1-2.6 2.6M3 16.6h7.4a2.2 2.2 0 1 1-2.2 2.2" />,
  drop: () => <Path d="M12 3.4c2.6 3 5.2 6.1 5.2 9.2A5.2 5.2 0 0 1 12 18a5.2 5.2 0 0 1-5.2-5.4c0-3.1 2.6-6.2 5.2-9.2z" />,
  sunrise: () => (
    <>
      <Path d="M12 3.6v7.2M9.2 7.6L12 4.4l2.8 3.2" />
      <Path d="M4 17h16M7.4 20.4h9.2" />
      <Path d="M8.4 13.4a3.6 3.6 0 0 1 7.2 0" />
    </>
  ),
  sunset: () => (
    <>
      <Path d="M12 3.6v7.2M9.2 7.6L12 10.8l2.8-3.2" />
      <Path d="M4 17h16M7.4 20.4h9.2" />
      <Path d="M8.4 13.4a3.6 3.6 0 0 1 7.2 0" />
    </>
  ),
  pin: () => (
    <>
      <Path d="M12 21c4-4.2 6.2-7.3 6.2-10.3A6.2 6.2 0 0 0 5.8 10.7C5.8 13.7 8 16.8 12 21z" />
      <Circle cx={12} cy={10.4} r={2.2} />
    </>
  ),
  search: () => (
    <>
      <Circle cx={11} cy={11} r={6.2} />
      <Path d="M15.6 15.6L20.4 20.4" />
    </>
  ),
  bell: () => (
    <>
      <Path d="M6.6 16.2V11a5.4 5.4 0 0 1 10.8 0v5.2l1.4 1.8H5.2l1.4-1.8z" />
      <Path d="M10.2 20.2a2 2 0 0 0 3.6 0" />
    </>
  ),
  clock: () => (
    <>
      <Circle cx={12} cy={12} r={8.2} />
      <Path d="M12 7.4V12l3 1.8" />
    </>
  ),
  chart: () => (
    <>
      <Path d="M4 4v16h16" />
      <Path d="M7.4 15.4l3.4-4 3 2.4 4.2-5.4" />
    </>
  ),
  calendar: () => (
    <>
      <Rect x={3.6} y={5.4} width={16.8} height={15} rx={4.2} />
      <Path d="M3.6 10h16.8M8.4 3.4v3.6M15.6 3.4v3.6" />
    </>
  ),
  share: () => (
    <>
      <Path d="M12 3.6v11.2M8.6 7L12 3.6 15.4 7" />
      <Path d="M5.6 13.4v4.6a2.4 2.4 0 0 0 2.4 2.4h8a2.4 2.4 0 0 0 2.4-2.4v-4.6" />
    </>
  ),
  back: () => <Path d="M14.4 5.6L8 12l6.4 6.4" />,
  chevron: () => <Path d="M9.6 5.6L16 12l-6.4 6.4" />,
  close: () => <Path d="M6.4 6.4l11.2 11.2M17.6 6.4L6.4 17.6" />,
  humidity: () => (
    <>
      <Path d="M12 3.4c2.3 2.7 4.6 5.5 4.6 8.2A4.6 4.6 0 0 1 12 16.2a4.6 4.6 0 0 1-4.6-4.6c0-2.7 2.3-5.5 4.6-8.2z" />
      <Path d="M4 20.4h16" />
    </>
  ),
  air: () => <Path d="M4 8.4h8.6a2.2 2.2 0 1 0-2.2-2.2M4 12h12.4a2.2 2.2 0 1 1-2.2 2.2M4 15.6h5.6" />,
  umbrella: () => (
    <>
      <Path d="M3.4 12a8.6 8.6 0 0 1 17.2 0z" />
      <Path d="M12 12v6.2a2.2 2.2 0 0 0 4.4 0" />
    </>
  ),
  uv: () => (
    <>
      <Circle cx={12} cy={12} r={3.6} />
      <Path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4" />
    </>
  ),
  layers: () => (
    <>
      <Path d="M12 3.4l8 4-8 4-8-4 8-4z" />
      <Path d="M4 12l8 4 8-4M4 16.6l8 4 8-4" />
    </>
  ),
  thermometer: () => (
    <>
      <Path d="M10 13.6V5.4a2.2 2.2 0 1 1 4.4 0v8.2a4.4 4.4 0 1 1-4.4 0z" />
      <Path d="M12.2 9v6" />
    </>
  ),
  settings: () => (
    <>
      <Circle cx={12} cy={12} r={3.2} />
      <Path d="M10 2.5h4l.6 2.4 2.1 1.2 2.4-.7 2 3.5-1.8 1.7v2.8l1.8 1.7-2 3.5-2.4-.7-2.1 1.2-.6 2.4h-4l-.6-2.4-2.1-1.2-2.4.7-2-3.5 1.8-1.7v-2.8L2.9 8.9l2-3.5 2.4.7 2.1-1.2Z" />
    </>
  ),
  info: () => (
    <>
      <Circle cx={12} cy={12} r={8.4} />
      <Path d="M12 10.6v5.2M12 7.4h.01" />
    </>
  ),
  book: () => (
    <>
      <Path d="M4.2 5.4c2.8-.5 5.4.2 7.8 2v11.2c-2.4-1.8-5-2.5-7.8-2V5.4z" />
      <Path d="M19.8 5.4c-2.8-.5-5.4.2-7.8 2v11.2c2.4-1.8 5-2.5 7.8-2V5.4z" />
    </>
  ),
  file: () => (
    <>
      <Path d="M6.4 3.6h7l4.2 4.2v12.6H6.4V3.6z" />
      <Path d="M13.4 3.6v4.2h4.2M9.2 12h5.6M9.2 15.4h4.4" />
    </>
  ),
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, size = 18, color, strokeWidth = 1.9 }: Props & { name: IconName }) {
  const render = paths[name];
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      {render({ size, color, strokeWidth })}
    </Svg>
  );
}

/** 12 个现象 → 图标名（白天/夜间只影响 clear） */
export const weatherIcon: Record<WeatherCode, IconName> = {
  clear: 'sun',
  clearNight: 'moon',
  partlyCloudy: 'cloud-sun',
  cloudy: 'cloud',
  overcast: 'cloud',
  fog: 'fog',
  drizzle: 'drizzle',
  rain: 'rain',
  thunder: 'thunder',
  snow: 'snow',
  sleet: 'snow',
  windy: 'wind',
  haze: 'fog',
  dust: 'wind',
  heavyRain: 'rain',
  heavySnow: 'snow',
  unknown: 'cloud',
};

/// <reference types="jest" />
import type { ScreenBundle } from '@day24/contract';
import { metricReadings } from './metricReadings';
import { solarReading } from '../../lib/sunDetail';

const current: ScreenBundle['current'] = {
  observedAt: '2026-12-27T23:24:00Z',
  text: '晴', condition: 'clear', temperature: 7, feelsLike: 7, humidity: 0.47, uvIndex: 0, pressure: 1018,
  wind: { degree: 0, compass: '北', scale: 2, speed: 9 },
  precip: { type: 'none' },
};

const readings = (fields: Partial<typeof current>, units: ScreenBundle['units'] = 'metric') =>
  metricReadings({ current: { ...current, ...fields }, units });

test('顺德清晨读数对应实际刻度，紫外线零值与正北风都保留', () => {
  const result = readings({});
  expect(result.uv).toEqual({ fraction: 0, text: '0', note: '较弱，无需防晒' });
  expect(result.humidity).toEqual({ fraction: 0.47, text: '47%', note: '舒适，体感宜人' });
  expect(result.feels).toMatchObject({ fraction: 0.45, text: '7°', note: '微凉，防风保暖' });
  expect(result.wind).toEqual({ bearing: 0, direction: '北风', speed: '9 km/h', scale: '2 级' });
  expect(result.pressure).toEqual({ text: '1018', fraction: 0.5475 });
});

test('英制温度对应同一刻度与建议，风速只格式化一次，气压仍为百帕', () => {
  const imperial = readings({ feelsLike: 44.6, wind: { ...current.wind, speed: 6 } }, 'imperial');
  expect(imperial.feels).toMatchObject({ text: '45°F', low: '-4°F', high: '104°F', note: readings({}).feels?.note });
  expect(imperial.feels?.fraction).toBeCloseTo(0.45);
  expect(imperial.wind.speed).toBe('6 mph');
  expect(imperial.pressure).toEqual(readings({}).pressure);
});

test('缺测或无效数值不生成零值指针，静风不标示来向', () => {
  const missing = readings({ uvIndex: undefined, pressure: undefined, humidity: undefined, feelsLike: NaN });
  expect(missing).toMatchObject({ uv: null, humidity: null, feels: null, pressure: null });
  expect(readings({ uvIndex: NaN, humidity: 1.1, pressure: 0 })).toMatchObject({ uv: null, humidity: null, pressure: null });
  const calm = readings({ wind: { ...current.wind, scale: 0, speed: 0 } }).wind;
  expect(calm).toEqual({ speed: '0 km/h', scale: '0 级', bearing: undefined, direction: '静风' });
  expect(readings({ wind: { ...current.wind, degree: NaN } }).wind.bearing).toBeUndefined();
});

test('罗盘与方位文案共享来向角，跨越正北时保持一致', () => {
  for (const [degree, direction] of [[45, '东北风'], [90, '东风'], [180, '南风'], [270, '西风'], [359, '北风']] as const) {
    expect(readings({ wind: { ...current.wind, degree } }).wind).toMatchObject({ bearing: degree, direction });
  }
});

test('色带覆盖完整区间，仪表极端值限位而读数不截断', () => {
  expect(readings({ humidity: 0 }).humidity).toMatchObject({ text: '0%', fraction: 0 });
  expect(readings({ uvIndex: 15, humidity: 1 })).toMatchObject({
    uv: { fraction: 1, note: '极高，尽量避晒' }, humidity: { fraction: 1, text: '100%' },
  });
  expect(readings({ pressure: 1013.25 }).pressure?.fraction).toBe(0.5);
  expect(readings({ pressure: 940, feelsLike: -29 })).toMatchObject({
    pressure: { fraction: 0, text: '940' }, feels: { fraction: 0, text: '-29°' },
  });
  expect(readings({ pressure: 1080, feelsLike: 50 })).toMatchObject({
    pressure: { fraction: 1, text: '1080' }, feels: { fraction: 1, text: '50°' },
  });
});

const solarData: Parameters<typeof solarReading>[0] = {
  updatedAt: current.observedAt, place: { name: '顺德区', lat: 22.85, lon: 113.29, tz: 'Asia/Shanghai' },
  sun: { sunrise: '07:06', sunset: '17:51', solarNoon: '12:28', polar: 'none',
    goldenHour: '17:15', blueHour: '18:12', dayLengthMinutes: 645 },
  days: [{ date: '2026-12-29', sunrise: '07:07', sunset: '17:52', condition: 'clear', min: 6, max: 16, text: '晴' }],
};

test('按地点日期和时间计算日落，分钟向下取整，十二小时制不影响轨迹', () => {
  const now = new Date('2026-12-27T23:24:30Z');
  const card = solarReading(solarData, now, false);
  expect(card).toMatchObject({ title: '距日落', label: '10小时26分', sunrise: '07:06', sunset: '17:51' });
  expect(card.progress).toBeCloseTo(18.5 / 645);
  expect(solarReading(solarData, now, true)).toMatchObject({
    sunrise: '早上7:06', sunset: '下午5:51', progress: card.progress,
  });
});

test('晨昏切换不残留太阳，日落后匹配明天的日出而非今天', () => {
  const at = (clock: string) => solarReading(solarData, new Date('2026-12-28T' + clock + '+08:00'), false);
  expect(at('06:56')).toMatchObject({ title: '距日出', label: '10分', night: true });
  expect(at('07:06')).toMatchObject({ title: '距日落', progress: 0, night: false });
  expect(at('17:50:30').label).toBe('不足 1 分钟');
  expect(at('17:51')).toMatchObject({ title: '距明早日出', label: '13小时16分', sunrise: '07:07', sunset: '17:52' });
  expect(at('19:00').progress).toBeUndefined();
  const night = solarReading({ ...solarData, days: [] }, new Date('2026-12-28T18:00:00+08:00'), false);
  expect(night.label).toBe('已日落');
  expect(night.progress).toBeUndefined();
});

test('跨当地午夜后不再把昨天的日出套给今天', () => {
  const now = new Date('2026-12-29T07:06:00+08:00');
  expect(solarReading(solarData, now, false)).toMatchObject({ label: '1分', title: '距日出', sunrise: '07:07' });
  expect(solarReading({ ...solarData, days: [] }, now, false).label).toBe('暂缺');
});

test('极昼、极夜不把算法占位时刻当成日出日落，缺测也不渲染太阳点', () => {
  const at = (fields: Partial<typeof solarData.sun>) => solarReading(
    { ...solarData, sun: { ...solarData.sun, ...fields } }, new Date(current.observedAt), false,
  );
  expect(at({ polar: 'midnightSun' })).toEqual({ title: '日出日落', label: '极昼', night: false });
  expect(at({ polar: 'polarNight' })).toEqual({ title: '日出日落', label: '极夜', night: true });
  for (const sunrise of ['--:--', '24:00', '08:67', '17:51']) {
    expect(at({ sunrise })).toEqual({ title: '日出日落', label: '暂缺' });
  }
});

test('高纬度日落跨过午夜，太阳点只在白昼弧线上', () => {
  const data = { ...solarData, sun: { ...solarData.sun, sunrise: '02:10', sunset: '00:40' } };
  const at = (time: string) => solarReading(data, new Date('2026-12-28T' + time + '+08:00'), false);
  expect(at('00:10')).toMatchObject({ title: '距日落', label: '30分' });
  expect(at('01:10')).toMatchObject({ title: '距日出', label: '1小时' });
  expect(at('23:10')).toMatchObject({ title: '距日落', label: '1小时30分' });
  expect(at('23:10').progress).toBeCloseTo(21 / 22.5);
});

test('夏令时切换夜按实际经过的时间计算', () => {
  const now = new Date('2026-03-07T23:00:00-05:00');
  const data = { ...solarData, updatedAt: now.toISOString(), place: { ...solarData.place, tz: 'America/New_York' },
    days: [{ ...solarData.days[0]!, date: '2026-03-08', sunrise: '07:00' }] };
  expect(solarReading(data, now, false).label).toBe('7小时');
});

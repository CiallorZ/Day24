/**
 * 海平面气压订正。
 *
 * 和风、MET Norway 已经报海平面气压（约 −3 m 到 3650 m），原样保留。
 * 彩云报本站气压：有同一 Open-Meteo 格点的 pressure_msl / surface_pressure 时按比值订正；
 * 否则在海拔已知时用假想空气柱静力学公式。海拔未知则保留原值。
 * 机场 METAR 的 QNH 只在海拔已知且低于 800 m 时投票。
 * NWS 优先用自带海平面气压；否则仅在站点海拔已知时订正本站气压。
 * Open-Meteo 只贡献 pressure_msl。
 */

export const GRAVITY = 9.80665;
export const DRY_AIR_GAS_CONSTANT = 287.05;
export const LAPSE_RATE_K_PER_M = 0.0065;
export const METAR_QNH_MAX_ELEVATION_M = 800;
export const ALREADY_SEA_LEVEL_HPA = 1.5;
export const PRESSURE_ELEVATION_MIN_M = -3;
export const PRESSURE_ELEVATION_MAX_M = 3650;

export type PressurePair = {
  pressureMsl?: number;
  surfacePressure?: number;
};

const finite = (value: number | undefined): value is number => value !== undefined && Number.isFinite(value);

export function roundPressure(value: number): number {
  return Math.round(value * 10) / 10;
}

/** 假想空气柱：meanT = stationT + 0.0065 * h / 2，再按标准静力学订正到海平面。 */
export function hydrostaticSeaLevelHpa(stationHpa: number, elevationM: number, stationTempC: number): number {
  const meanT = stationTempC + LAPSE_RATE_K_PER_M * elevationM / 2;
  const kelvin = meanT + 273.15;
  if (!Number.isFinite(kelvin) || kelvin <= 0) return stationHpa;
  return stationHpa * Math.exp(GRAVITY * elevationM / (DRY_AIR_GAS_CONSTANT * kelvin));
}

export function alreadyCloserToSeaLevel(rawHpa: number, seaLevelHpa: number, surfaceHpa: number): boolean {
  return Math.abs(rawHpa - seaLevelHpa) + ALREADY_SEA_LEVEL_HPA < Math.abs(rawHpa - surfaceHpa);
}

export function reduceStationPressure(input: {
  stationHpa: number;
  stationTempC?: number;
  elevationM?: number;
  pair?: PressurePair;
}): number {
  const { stationHpa, stationTempC, elevationM, pair } = input;
  if (!Number.isFinite(stationHpa)) return stationHpa;

  const msl = pair?.pressureMsl;
  const surface = pair?.surfacePressure;
  if (finite(msl) && finite(surface) && surface > 0) {
    if (alreadyCloserToSeaLevel(stationHpa, msl, surface)) return roundPressure(stationHpa);
    return roundPressure(stationHpa * (msl / surface));
  }

  if (finite(elevationM) && finite(stationTempC)) {
    return roundPressure(hydrostaticSeaLevelHpa(stationHpa, elevationM, stationTempC));
  }
  return roundPressure(stationHpa);
}

export function metarQnhVote(pressureHpa: number | undefined, elevationM: number | undefined): number | undefined {
  if (!finite(pressureHpa) || !finite(elevationM)) return undefined;
  if (elevationM >= METAR_QNH_MAX_ELEVATION_M) return undefined;
  return pressureHpa;
}

export function nwsSeaLevelPressure(input: {
  seaLevelHpa?: number;
  stationHpa?: number;
  stationTempC?: number;
  elevationM?: number;
  pair?: PressurePair;
}): number | undefined {
  if (finite(input.seaLevelHpa)) return roundPressure(input.seaLevelHpa);
  if (!finite(input.stationHpa)) return undefined;
  if (!finite(input.elevationM)) return undefined;
  return reduceStationPressure({
    stationHpa: input.stationHpa,
    stationTempC: input.stationTempC,
    elevationM: input.elevationM,
    pair: input.pair,
  });
}

export function openMeteoSeaLevelPressure(pressureMsl: number | undefined): number | undefined {
  return finite(pressureMsl) ? roundPressure(pressureMsl) : undefined;
}

export function hourPressurePair(
  hourly: { time: number[]; pressure_msl?: Array<number | null>; surface_pressure?: Array<number | null> } | undefined,
  atMs: number,
): PressurePair | undefined {
  if (!hourly?.time.length) return undefined;
  const target = atMs / 1000;
  let best = 0;
  let bestDelta = Math.abs((hourly.time[0] ?? 0) - target);
  for (let index = 1; index < hourly.time.length; index += 1) {
    const delta = Math.abs((hourly.time[index] ?? 0) - target);
    if (delta < bestDelta) {
      best = index;
      bestDelta = delta;
    }
  }
  if (bestDelta > 90 * 60) return undefined;
  const pressureMsl = hourly.pressure_msl?.[best];
  const surfacePressure = hourly.surface_pressure?.[best];
  return {
    ...(typeof pressureMsl === 'number' ? { pressureMsl } : {}),
    ...(typeof surfacePressure === 'number' ? { surfacePressure } : {}),
  };
}

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  alreadyCloserToSeaLevel,
  hydrostaticSeaLevelHpa,
  metarQnhVote,
  nwsSeaLevelPressure,
  openMeteoSeaLevelPressure,
  reduceStationPressure,
} from './pressure-reference.js';

const near = (actual: number, expected: number, tolerance = 0.6) => {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≉ ${expected} (±${tolerance})`);
};

test('沿海接近海平面时，本站气压几乎不必订正', () => {
  const reduced = reduceStationPressure({
    stationHpa: 1013.2,
    stationTempC: 18,
    elevationM: 4,
    pair: { pressureMsl: 1013.4, surfacePressure: 1013.0 },
  });
  near(reduced, 1013.6, 0.3);
});

test('低于海平面时比值法仍然成立', () => {
  const reduced = reduceStationPressure({
    stationHpa: 1024,
    stationTempC: 28,
    elevationM: -3,
    pair: { pressureMsl: 1012, surfacePressure: 1024 },
  });
  near(reduced, 1012, 0.2);
});

test('北京约 50 m、成都约 500 m、昆明约 1900 m、拉萨约 3650 m 都能订正到海平面附近', () => {
  const beijing = reduceStationPressure({
    stationHpa: 1007,
    stationTempC: 2,
    elevationM: 50,
    pair: { pressureMsl: 1013, surfacePressure: 1007 },
  });
  near(beijing, 1013, 0.3);

  const chengdu = reduceStationPressure({
    stationHpa: 955,
    stationTempC: 8,
    elevationM: 500,
    pair: { pressureMsl: 1016, surfacePressure: 956 },
  });
  near(chengdu, 1015, 1.2);

  const kunming = reduceStationPressure({
    stationHpa: 810,
    stationTempC: 10,
    elevationM: 1890,
    pair: { pressureMsl: 1018, surfacePressure: 811 },
  });
  near(kunming, 1016.7, 1.5);

  const lhasa = reduceStationPressure({
    stationHpa: 652,
    stationTempC: 4,
    elevationM: 3650,
    pair: { pressureMsl: 1014.6, surfacePressure: 653 },
  });
  near(lhasa, 1013.1, 1.5);
});

test('已经比订正值更接近海平面超过 1.5 hPa 时不再二次订正', () => {
  assert.equal(alreadyCloserToSeaLevel(1013.2, 1013.4, 1006), true);
  const kept = reduceStationPressure({
    stationHpa: 1013.2,
    stationTempC: 5,
    elevationM: 50,
    pair: { pressureMsl: 1013.4, surfacePressure: 1006 },
  });
  assert.equal(kept, 1013.2);
});

test('没有成对气压时回退到假想空气柱；海拔未知则保留原值', () => {
  const hydrostatic = hydrostaticSeaLevelHpa(955, 500, 8);
  assert.ok(hydrostatic > 1000 && hydrostatic < 1030);
  const reduced = reduceStationPressure({ stationHpa: 955, stationTempC: 8, elevationM: 500 });
  near(reduced, hydrostatic, 0.1);
  assert.equal(reduceStationPressure({ stationHpa: 955, stationTempC: 8 }), 955);
});

test('METAR QNH 只在海拔已知且低于 800 m 时投票', () => {
  assert.equal(metarQnhVote(1021, 35), 1021);
  assert.equal(metarQnhVote(1021, 800), undefined);
  assert.equal(metarQnhVote(1021, undefined), undefined);
  assert.equal(metarQnhVote(undefined, 35), undefined);
});

test('NWS 优先用自带海平面气压；否则仅在站点海拔已知时订正', () => {
  assert.equal(nwsSeaLevelPressure({ seaLevelHpa: 1014.2, stationHpa: 1008, elevationM: 50 }), 1014.2);
  const corrected = nwsSeaLevelPressure({ stationHpa: 1007, stationTempC: 2, elevationM: 50 });
  assert.ok((corrected ?? 0) > 1010);
  assert.equal(nwsSeaLevelPressure({ stationHpa: 1007, stationTempC: 2 }), undefined);
});

test('Open-Meteo 只贡献 pressure_msl', () => {
  assert.equal(openMeteoSeaLevelPressure(1014.64), 1014.6);
  assert.equal(openMeteoSeaLevelPressure(undefined), undefined);
});

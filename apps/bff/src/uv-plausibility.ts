/**
 * 紫外线合理性钳制：按纬度与日期估算晴空正午 UVI 上限。
 * 上游给出远超天文可能的值（如北京冬日 15）时标缺测，不原样展示、不填 0。
 * 模型：太阳赤纬 δ、正午高度角 h=90-|φ-δ|，UVI≈13*sin(h)^1.6（赤道正午约 13），
 * 再留 25% 余量给高原/雪面反射/臭氧偏低；超限即视为上游错误。
 */
export function maxPlausibleUv(lat: number, date: Date): number {
  const start = Date.UTC(date.getUTCFullYear(), 0, 0);
  const dayOfYear = Math.floor((date.getTime() - start) / 86400000);
  const declination = -23.44 * Math.cos((2 * Math.PI * (dayOfYear + 10)) / 365);
  const noonAltitude = 90 - Math.abs(lat - declination);
  if (noonAltitude <= 0) return 0.5;
  const clearSky = 13 * Math.pow(Math.sin(noonAltitude * Math.PI / 180), 1.6);
  return Math.max(0.5, clearSky * 1.25);
}

export function plausibleUv(value: number | undefined, lat: number, date: Date): number | undefined {
  if (value === undefined || !Number.isFinite(value) || value < 0) return undefined;
  return value <= maxPlausibleUv(lat, date) ? value : undefined;
}

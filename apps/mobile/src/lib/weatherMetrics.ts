export function averageDailyPrecipitation(days: readonly { precipMm?: number }[]): number | null {
  const values = days.flatMap((day) => day.precipMm === undefined ? [] : [day.precipMm]);
  if (!values.length) return null;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

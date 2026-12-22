export function averageDailyPrecipitation(days: readonly { precipMm: number }[]): number | null {
  if (!days.length) return null;
  return days.reduce((total, day) => total + day.precipMm, 0) / days.length;
}

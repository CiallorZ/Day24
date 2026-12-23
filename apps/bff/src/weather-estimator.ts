export type EstimateSample = { source: string; value: number; weight: number };
export type EstimateResult = {
  value: number;
  spread: number;
  rejected: string[];
  sampleCount: number;
};

function weightedMedian(samples: EstimateSample[]): number {
  const sorted = [...samples].sort((a, b) => a.value - b.value);
  const total = sorted.reduce((sum, sample) => sum + sample.weight, 0);
  let cumulative = 0;
  for (const sample of sorted) {
    cumulative += sample.weight;
    if (cumulative >= total / 2) return sample.value;
  }
  return sorted[sorted.length - 1]!.value;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/** 多源稳健估计：先检查物理有效性，再用中位数与 MAD 剔除离群值。 */
export function robustEstimate(input: EstimateSample[], tolerance: number): EstimateResult | null {
  const samples = input.filter((sample) => Number.isFinite(sample.value) && sample.weight > 0);
  if (!samples.length) return null;
  const spread = Math.max(...samples.map((sample) => sample.value)) - Math.min(...samples.map((sample) => sample.value));
  if (samples.length === 1) return { value: samples[0]!.value, spread: 0, rejected: [], sampleCount: 1 };

  // 双源没有第三个裁判，分歧过大时保留高可信源，避免平均出不存在的天气。
  if (samples.length === 2 && spread > tolerance) {
    const selected = [...samples].sort((a, b) => b.weight - a.weight)[0]!;
    const rejected = samples.filter((sample) => sample !== selected).map((sample) => sample.source);
    return { value: selected.value, spread, rejected, sampleCount: samples.length };
  }

  const center = weightedMedian(samples);
  const deviations = samples.map((sample) => Math.abs(sample.value - center));
  const threshold = Math.max(tolerance, median(deviations) * 3);
  const accepted = samples.filter((sample) => Math.abs(sample.value - center) <= threshold);
  const rejected = samples.filter((sample) => !accepted.includes(sample)).map((sample) => sample.source);
  const weight = accepted.reduce((sum, sample) => sum + sample.weight, 0);
  const value = accepted.reduce((sum, sample) => sum + sample.value * sample.weight, 0) / weight;
  return { value, spread, rejected, sampleCount: samples.length };
}

export const roundEstimate = (value: number) => Math.round(value * 10) / 10;

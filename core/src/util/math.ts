export const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

/** Min-max normalisation onto 0 to 1. */
export const normalise = (value: number, low: number, high: number): number =>
  high <= low ? 0 : clamp01((value - low) / (high - low));

export const mean = (values: number[]): number =>
  values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : NaN;

/** Sample standard deviation (n − 1). NaN for fewer than two values. */
export const sd = (values: number[]): number => {
  if (values.length < 2) return NaN;
  const centre = mean(values);
  return Math.sqrt(values.reduce((sum, value) => sum + (value - centre) ** 2, 0) / (values.length - 1));
};

export const median = (values: number[]): number => {
  if (!values.length) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
};

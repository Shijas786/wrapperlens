import { median } from "./analysis";
import type { AnalysisResponse } from "./types";

export function hourlySpreads(a: AnalysisResponse) {
  const end = Math.floor(Date.parse(a.generatedAt) / 3600000) * 3600;
  const series = a.wrappers.filter(row => row.calculation.includedInReference)
    .map(row => a.hourlyCloses?.[row.solanaMint!]);
  return Array.from({ length: 24 }, (_, index) => {
    const time = end - (24 - index) * 3600;
    const values = series.map(closes => closes?.[time]).filter((n): n is number => n !== undefined && n > 0 && Number.isFinite(n));
    // Changing the cohort between hours would create gaps unrelated to price movement.
    const reference = values.length === series.length && values.length >= 2 ? median(values) : null;
    const bps = reference ? (Math.max(...values) - Math.min(...values)) / reference * 10000 : null;
    return { time, bps };
  });
}

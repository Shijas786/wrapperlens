import { DEFAULT_THRESHOLDS, formatSpread } from "./analysis";
import type { AnalysisResponse, Thresholds, WrapperAnalysis, WrapperStatus } from "./types";

export const verdicts = {
  COMPARABLE_SPREAD: ["Comparable spread", "good"],
  NO_CLEAR_SPREAD: ["No clear spread", "neutral"],
  REVIEW_REQUIRED: ["Review required", "warn"],
  INSUFFICIENT_DATA: ["Insufficient data", "warn"],
};

export const statuses: Record<WrapperStatus, string> = {
  ELIGIBLE: "Eligible", NO_SOLANA_MINT: "No Solana mint", DUPLICATE_MINT: "Duplicate mint",
  NO_SOLANA_POOLS: "No pools", MISSING_PRICE: "Missing price", MISSING_LIQUIDITY: "Missing liquidity",
  BELOW_THRESHOLD: "Below threshold", POSSIBLE_UNIT_MISMATCH: "Check units",
  PRICE_OUTLIER: "Price outlier", API_ERROR: "Request failed",
};

export function customRules(t: Thresholds) {
  return t.minReserveUsd !== DEFAULT_THRESHOLDS.minReserveUsd || t.minVolume24hUsd !== DEFAULT_THRESHOLDS.minVolume24hUsd;
}

export function spreadText(a: AnalysisResponse) {
  return a.spreadBps === null ? "No spread available" : formatSpread(a.spreadBps, a.thresholds.minDisplayedSpreadBps);
}

export function summarize(a: AnalysisResponse) {
  const sorted = a.wrappers.filter(row => row.calculation.includedInReference)
    .sort((x, y) => x.observedPriceUsd! - y.observedPriceUsd!);
  const reasons = new Map<string, number>();
  for (const row of a.wrappers) {
    if (!row.solanaMint || row.status === "DUPLICATE_MINT" || row.status === "ELIGIBLE") continue;
    const label = statuses[row.status];
    reasons.set(label, (reasons.get(label) ?? 0) + 1);
  }
  const breakdown = Array.from(reasons, ([label, count]) => `${label}: ${count}`).join(" · ");
  const coverage = `${sorted.length} of ${a.solanaWrappersFound} Solana mints eligible`;
  const name = (row: WrapperAnalysis) => sorted.some(other => other !== row && other.symbol === row.symbol)
    ? `${row.symbol} (${row.issuerName ?? row.name})` : row.symbol;
  const low = sorted[0], high = sorted[sorted.length - 1];
  let insight = a.verdictExplanation;
  if (a.spreadBps !== null && sorted.length >= 2) {
    const gap = a.spreadBps === 0
      ? "All eligible wrappers have the same pool price."
      : `${name(high)} has the highest observed price and ${name(low)} the lowest.`;
    const qualifier = a.verdict === "REVIEW_REQUIRED" ? a.verdictExplanation
      : `The gap ${a.verdict === "COMPARABLE_SPREAD" ? "meets" : "falls below"} the ${a.thresholds.minDisplayedSpreadBps} bps threshold.`;
    insight = `${gap} ${qualifier}`;
  }
  const t = a.thresholds;
  const rules = `${customRules(t) ? "Custom" : "Default"} minimums: $${t.minReserveUsd.toLocaleString("en-US")} reserve · $${t.minVolume24hUsd.toLocaleString("en-US")} 24h volume`;
  const pair = sorted.length >= 2 ? `${name(low)}  /  ${name(high)}` : sorted.length ? name(low) : "No eligible wrappers";
  return { sorted, coverage, breakdown, insight, rules, pair };
}

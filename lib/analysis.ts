import type {
  AnalysisComputation,
  AnalysisResponse,
  PoolObservation,
  RequestReceipt,
  RwaToken,
  Thresholds,
  WrapperAnalysis,
  WrapperStatus,
} from "./types";

export const DEFAULT_THRESHOLDS: Thresholds = {
  minReserveUsd: 50_000,
  minVolume24hUsd: 10_000,
  outlierReviewFraction: 0.05,
  minDisplayedSpreadBps: 25,
};

export function finiteNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function positiveFiniteNumber(value: unknown): number | null {
  const parsed = finiteNumber(value);
  return parsed !== null && parsed > 0 ? parsed : null;
}

export function median(values: number[]): number | null {
  const clean = values.filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
  if (clean.length === 0) return null;
  const middle = Math.floor(clean.length / 2);
  if (clean.length % 2 === 1) return clean[middle];
  return (clean[middle - 1] + clean[middle]) / 2;
}

export function deviationBps(price: number, referencePrice: number): number | null {
  if (!Number.isFinite(price) || !Number.isFinite(referencePrice) || referencePrice <= 0) return null;
  return ((price - referencePrice) / referencePrice) * 10_000;
}

export function selectPrimaryPool(pools: PoolObservation[]): PoolObservation | null {
  let selected: PoolObservation | null = null;
  for (const pool of pools) {
    if (positiveFiniteNumber(pool.priceUsd) === null || positiveFiniteNumber(pool.reserveUsd) === null) continue;
    if (!selected || (pool.reserveUsd ?? 0) > (selected.reserveUsd ?? 0)) selected = pool;
  }
  return selected;
}

const UNIT_RATIO_TARGETS = [
  31.1035,
  32.1507,
  100,
  50,
  25,
  20,
  10,
  5,
  4,
  3,
  2.5,
  2,
  1.5,
  4 / 3,
  1.25,
  1.2,
];

export function detectPossibleUnitMismatch(price: number, reference: number): number | null {
  if (!Number.isFinite(price) || !Number.isFinite(reference) || price <= 0 || reference <= 0) return null;
  const ratio = Math.max(price, reference) / Math.min(price, reference);
  if (ratio < 1.15) return null;
  for (const target of UNIT_RATIO_TARGETS) {
    const tolerance = target >= 10 ? 0.012 : 0.008;
    if (Math.abs(ratio - target) / target <= tolerance) return target;
  }
  return null;
}

export interface WrapperPoolSuccess {
  ok: true;
  pools: PoolObservation[];
  receipt: RequestReceipt;
}

export interface WrapperPoolFailure {
  ok: false;
  error: string;
  receipt: RequestReceipt;
}

export type WrapperPoolResult = WrapperPoolSuccess | WrapperPoolFailure;

export interface AnalyzeInput {
  rwaId: string;
  tokens: RwaToken[];
  poolResults: Map<string, WrapperPoolResult>;
  thresholds?: Thresholds;
}

function emptyCalculation() {
  return {
    preliminaryMedianPriceUsd: null,
    finalReferencePriceUsd: null,
    includedInReference: false,
    distanceFromPreliminaryMedianPct: null,
    matchedRatio: null,
  };
}

export function solanaMintOf(token: RwaToken): string | null {
  const mint = token.platforms?.solana;
  return typeof mint === "string" ? mint.trim() || null : null;
}

// Subtracting two decimal prices can put an exact threshold a few ulps below it.
function snapFraction(value: number, threshold: number): number {
  return Math.abs(value - threshold) <= 2 * Number.EPSILON ? threshold : value;
}

export function formatSpread(value: number, threshold: number): string {
  const rounded = value.toFixed(1);
  if (Number(rounded) === threshold && value !== threshold) {
    return `${value < threshold ? "<" : ">"}${threshold} bps`;
  }
  return `${rounded} bps`;
}

function makeBaseRow(rwaId: string, token: RwaToken): WrapperAnalysis {
  const solanaMint = solanaMintOf(token);
  return {
    rwaId,
    coinId: token.id ?? null,
    symbol: token.symbol?.toUpperCase() ?? "UNKNOWN",
    name: token.name ?? token.id ?? "Unnamed wrapper",
    issuerId: token.issuer_details?.id ?? null,
    issuerName: token.issuer_details?.name ?? null,
    solanaMint,
    solscanUrl: solanaMint ? `https://solscan.io/token/${solanaMint}` : null,
    poolsExamined: 0,
    primaryPoolAddress: null,
    primaryPoolName: null,
    primaryDex: null,
    primaryPoolSolscanUrl: null,
    observedPriceUsd: null,
    reserveUsd: null,
    volume24hUsd: null,
    deviationBps: null,
    status: "ELIGIBLE",
    exclusionReasons: [],
    receipts: [],
    calculation: emptyCalculation(),
  };
}

function exclude(row: WrapperAnalysis, status: WrapperStatus, reason: string) {
  row.status = status;
  if (!row.exclusionReasons.includes(reason)) row.exclusionReasons.push(reason);
}

export function analyzeWrappers(input: AnalyzeInput): AnalysisComputation {
  const thresholds = input.thresholds ?? DEFAULT_THRESHOLDS;
  const seenMints = new Set<string>();
  const rows = input.tokens.map((token, index) => {
    const row = makeBaseRow(input.rwaId, token);

    if (!row.solanaMint) {
      exclude(row, "NO_SOLANA_MINT", "The RWA token entry does not include a Solana contract address.");
      return row;
    }

    if (seenMints.has(row.solanaMint)) {
      exclude(row, "DUPLICATE_MINT", "Another listing already represents this Solana mint. It is counted only once.");
      return row;
    }
    seenMints.add(row.solanaMint);
    // Also accept the original coin-keyed inputs from direct callers.
    const poolResult = input.poolResults.get(`solana:${row.solanaMint}`)
      ?? input.poolResults.get(token.id ?? token.symbol ?? token.name ?? `token-${index}`);
    if (!poolResult) {
      exclude(row, "API_ERROR", "No Solana pool result was available for this wrapper.");
      return row;
    }
    row.receipts.push(poolResult.receipt);

    if (!poolResult.ok) {
      exclude(row, "API_ERROR", `Solana pool request failed: ${poolResult.error}`);
      return row;
    }

    row.poolsExamined = poolResult.pools.length;
    if (poolResult.pools.length === 0) {
      exclude(row, "NO_SOLANA_POOLS", "The onchain endpoint returned no Solana pools for this exact mint.");
      return row;
    }

    const primaryPool = selectPrimaryPool(poolResult.pools);
    if (!primaryPool) {
      const anyValidPrice = poolResult.pools.some((pool) => pool.priceUsd !== null && pool.priceUsd > 0);
      if (!anyValidPrice) {
        exclude(row, "MISSING_PRICE", "No returned pool has a valid positive token_price_usd.");
      } else {
        exclude(row, "MISSING_LIQUIDITY", "No returned pool with a valid price has a valid positive reserve_in_usd.");
      }
      return row;
    }

    row.primaryPoolAddress = primaryPool.address;
    row.primaryPoolName = primaryPool.name;
    row.primaryDex = primaryPool.dex;
    row.primaryPoolSolscanUrl = primaryPool.address ? `https://solscan.io/account/${primaryPool.address}` : null;
    row.observedPriceUsd = primaryPool.priceUsd;
    row.reserveUsd = primaryPool.reserveUsd;
    row.volume24hUsd = primaryPool.volume24hUsd;

    if (row.observedPriceUsd === null || row.observedPriceUsd <= 0) {
      exclude(row, "MISSING_PRICE", "The selected pool does not have a valid positive token_price_usd.");
      return row;
    }
    if (row.reserveUsd === null || row.reserveUsd < 0 || row.volume24hUsd === null || row.volume24hUsd < 0) {
      exclude(row, "MISSING_LIQUIDITY", "The selected pool is missing valid reserve or 24-hour volume data.");
      return row;
    }
    return row;
  });
  return compare(rows, thresholds);
}

function compare(rows: WrapperAnalysis[], thresholds: Thresholds): AnalysisComputation {
  for (const row of rows) {
    if (row.status !== "ELIGIBLE" || row.reserveUsd === null || row.volume24hUsd === null) continue;
    if (row.reserveUsd < thresholds.minReserveUsd || row.volume24hUsd < thresholds.minVolume24hUsd) {
      const reasons = [];
      if (row.reserveUsd < thresholds.minReserveUsd) reasons.push(`primary pool reserve below $${thresholds.minReserveUsd.toLocaleString()}`);
      if (row.volume24hUsd < thresholds.minVolume24hUsd) reasons.push(`primary pool 24h volume below $${thresholds.minVolume24hUsd.toLocaleString()}`);
      exclude(row, "BELOW_THRESHOLD", `Below product thresholds: ${reasons.join(" and ")}.`);
    }
  }

  const initiallyEligible = rows.filter((row) => row.status === "ELIGIBLE" && row.observedPriceUsd !== null);
  const preliminaryMedianPriceUsd = median(initiallyEligible.map((row) => row.observedPriceUsd as number));

  if (preliminaryMedianPriceUsd !== null) {
    for (const row of initiallyEligible) {
      const price = row.observedPriceUsd as number;
      const distance = snapFraction(Math.abs(price - preliminaryMedianPriceUsd) / preliminaryMedianPriceUsd, thresholds.outlierReviewFraction);
      const matchedRatio = detectPossibleUnitMismatch(price, preliminaryMedianPriceUsd);
      row.calculation.preliminaryMedianPriceUsd = preliminaryMedianPriceUsd;
      row.calculation.distanceFromPreliminaryMedianPct = distance * 100;
      row.calculation.matchedRatio = matchedRatio;
      if (matchedRatio !== null) {
        exclude(
          row,
          "POSSIBLE_UNIT_MISMATCH",
          `Observed price is close to a ${matchedRatio}x ratio of the preliminary median; this may be a unit or share-count mismatch.`,
        );
      } else if (distance >= thresholds.outlierReviewFraction) {
        exclude(
          row,
          "PRICE_OUTLIER",
          `Observed price is ${(distance * 100).toFixed(2)}% from the preliminary median, meeting the ${(thresholds.outlierReviewFraction * 100).toFixed(0)}% review threshold.`,
        );
      }
    }
  }

  const referenceRows = rows.filter((row) => row.status === "ELIGIBLE" && row.observedPriceUsd !== null);
  const referencePriceUsd = median(referenceRows.map((row) => row.observedPriceUsd as number));

  for (const row of rows) {
    row.calculation.finalReferencePriceUsd = referencePriceUsd;
    row.calculation.includedInReference = row.status === "ELIGIBLE" && row.observedPriceUsd !== null;
    if (row.calculation.includedInReference && referencePriceUsd !== null && row.observedPriceUsd !== null) {
      row.deviationBps = deviationBps(row.observedPriceUsd, referencePriceUsd);
    }
  }

  let spreadBps: number | null = null;
  let highestObservedCoinId: string | null = null;
  let lowestObservedCoinId: string | null = null;

  if (referencePriceUsd !== null && referenceRows.length >= 2) {
    let highest = referenceRows[0];
    let lowest = referenceRows[0];
    for (const row of referenceRows) {
      if ((row.observedPriceUsd as number) > (highest.observedPriceUsd as number)) highest = row;
      if ((row.observedPriceUsd as number) < (lowest.observedPriceUsd as number)) lowest = row;
    }
    const fraction = ((highest.observedPriceUsd as number) - (lowest.observedPriceUsd as number)) / referencePriceUsd;
    spreadBps = snapFraction(fraction, thresholds.minDisplayedSpreadBps / 10_000) * 10_000;
    highestObservedCoinId = highest.coinId;
    lowestObservedCoinId = lowest.coinId;
  }

  const reviewReasons: string[] = [];
  for (const row of rows) {
    if (row.status === "POSSIBLE_UNIT_MISMATCH") reviewReasons.push(`${row.symbol}: possible unit mismatch`);
    if (row.status === "PRICE_OUTLIER") reviewReasons.push(`${row.symbol}: price outlier`);
    if (row.status === "API_ERROR") reviewReasons.push(`${row.symbol}: source request failed`);
  }

  let verdict: AnalysisComputation["verdict"];
  let verdictExplanation: string;
  if (referenceRows.length < 2 || referencePriceUsd === null) {
    verdict = "INSUFFICIENT_DATA";
    verdictExplanation = "A spread requires at least two distinct Solana mints that pass the liquidity and price checks.";
  } else if (reviewReasons.length > 0) {
    verdict = "REVIEW_REQUIRED";
    verdictExplanation = `Check the excluded rows before interpreting the spread. ${reviewReasons.join("; ")}.`;
  } else {
    const threshold = thresholds.minDisplayedSpreadBps;
    const meets = (spreadBps ?? 0) >= threshold;
    verdict = meets ? "COMPARABLE_SPREAD" : "NO_CLEAR_SPREAD";
    verdictExplanation = `The high–low gap of ${formatSpread(spreadBps ?? 0, threshold)} ${meets ? "meets" : "falls below"} the ${threshold} bps threshold.`;
  }

  return {
    wrappers: rows,
    referencePriceUsd,
    preliminaryMedianPriceUsd,
    spreadBps,
    verdict,
    verdictExplanation,
    eligibleForComparisonCount: referenceRows.length,
    includedInReferenceCount: referenceRows.length,
    highestObservedCoinId,
    lowestObservedCoinId,
    reviewReasons,
  };
}

export function simulate(source: AnalysisResponse, thresholds: Thresholds): AnalysisResponse {
  const rows = source.wrappers.map((row): WrapperAnalysis => {
    const recalculable = ["ELIGIBLE", "BELOW_THRESHOLD", "PRICE_OUTLIER", "POSSIBLE_UNIT_MISMATCH"].includes(row.status);
    return {
      ...row, deviationBps: null, calculation: emptyCalculation(),
      status: recalculable ? "ELIGIBLE" : row.status,
      exclusionReasons: recalculable ? [] : row.exclusionReasons,
    };
  });
  const result = compare(rows, thresholds);
  return {
    ...source, thresholds, wrappers: rows,
    wrappersEligibleForComparison: result.eligibleForComparisonCount,
    referencePriceUsd: result.referencePriceUsd, spreadBps: result.spreadBps,
    verdict: result.verdict, verdictExplanation: result.verdictExplanation,
  };
}

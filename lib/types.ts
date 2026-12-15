export type AssetType = "stock" | "commodity" | "etf" | string;

export interface RwaListItem {
  id: string;
  symbol: string;
  name: string;
  asset_type: AssetType;
}

export interface IssuerDetails {
  id?: string;
  name?: string;
}

export interface RwaToken {
  id?: string;
  symbol?: string;
  name?: string;
  platforms?: Record<string, string>;
  issuer_details?: IssuerDetails;
  [key: string]: unknown;
}

export interface RwaDetail extends RwaListItem {
  tokens?: RwaToken[];
  tokenized_market_data?: Record<string, unknown>;
  last_updated?: string;
  [key: string]: unknown;
}

export interface PoolAttributes {
  address?: string;
  name?: string;
  token_price_usd?: unknown;
  reserve_in_usd?: unknown;
  volume_usd?: { h24?: unknown; [key: string]: unknown };
  pool_created_at?: string;
  [key: string]: unknown;
}

export interface PoolResource {
  id?: string;
  type?: string;
  attributes?: PoolAttributes;
  relationships?: Record<string, unknown>;
}

export interface IncludedResource {
  id?: string;
  type?: string;
  attributes?: Record<string, unknown>;
}

export interface PoolResponse {
  data?: PoolResource[];
  included?: IncludedResource[];
}

export interface RequestReceipt {
  id: string;
  purpose: "rwa_list" | "rwa_detail" | "solana_pools" | "rwa_tickers" | "pool_history";
  endpointPath: string;
  query?: Record<string, string | number | boolean>;
  httpStatus: number | null;
  requestTimestamp: string;
  durationMs: number;
  error?: string;
  curl: string;
  raw?: unknown;
}

export interface PoolObservation {
  address: string | null;
  name: string | null;
  dex: string | null;
  priceUsd: number | null;
  reserveUsd: number | null;
  volume24hUsd: number | null;
  poolCreatedAt: string | null;
  raw: PoolResource;
}

export type WrapperStatus =
  | "ELIGIBLE"
  | "NO_SOLANA_MINT"
  | "DUPLICATE_MINT"
  | "NO_SOLANA_POOLS"
  | "MISSING_PRICE"
  | "MISSING_LIQUIDITY"
  | "BELOW_THRESHOLD"
  | "POSSIBLE_UNIT_MISMATCH"
  | "PRICE_OUTLIER"
  | "API_ERROR";

export type Verdict =
  | "COMPARABLE_SPREAD"
  | "NO_CLEAR_SPREAD"
  | "REVIEW_REQUIRED"
  | "INSUFFICIENT_DATA";

export interface WrapperCalculation {
  preliminaryMedianPriceUsd: number | null;
  finalReferencePriceUsd: number | null;
  includedInReference: boolean;
  distanceFromPreliminaryMedianPct: number | null;
  matchedRatio: number | null;
}

export interface WrapperAnalysis {
  rwaId: string;
  coinId: string | null;
  symbol: string;
  name: string;
  issuerId: string | null;
  issuerName: string | null;
  solanaMint: string | null;
  solscanUrl: string | null;
  poolsExamined: number;
  primaryPoolAddress: string | null;
  primaryPoolName: string | null;
  primaryDex: string | null;
  primaryPoolSolscanUrl: string | null;
  observedPriceUsd: number | null;
  reserveUsd: number | null;
  volume24hUsd: number | null;
  deviationBps: number | null;
  status: WrapperStatus;
  exclusionReasons: string[];
  receipts: RequestReceipt[];
  calculation: WrapperCalculation;
}

export interface Thresholds {
  minReserveUsd: number;
  minVolume24hUsd: number;
  outlierReviewFraction: number;
  minDisplayedSpreadBps: number;
}

export interface AnalysisComputation {
  wrappers: WrapperAnalysis[];
  referencePriceUsd: number | null;
  preliminaryMedianPriceUsd: number | null;
  spreadBps: number | null;
  verdict: Verdict;
  verdictExplanation: string;
  eligibleForComparisonCount: number;
  includedInReferenceCount: number;
  highestObservedCoinId: string | null;
  lowestObservedCoinId: string | null;
  reviewReasons: string[];
}

export interface AnalysisResponse {
  generatedAt: string;
  hourlyCloses?: Record<string, Record<number, number>>;
  rwa: {
    id: string;
    symbol: string;
    name: string;
    assetType: AssetType;
  };
  thresholds: Thresholds;
  solanaWrappersFound: number;
  wrappersEligibleForComparison: number;
  referencePriceUsd: number | null;
  spreadBps: number | null;
  verdict: Verdict;
  verdictExplanation: string;
  partial: boolean;
  wrappers: WrapperAnalysis[];
  receipts: RequestReceipt[];
  limitations: string[];
}

export interface ApiErrorResponse {
  error: string;
  detail?: string;
}

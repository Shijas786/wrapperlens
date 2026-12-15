import { analyzeWrappers, DEFAULT_THRESHOLDS, type WrapperPoolResult } from "./analysis";
import type {
  AnalysisResponse,
  IncludedResource,
  PoolObservation,
  PoolResource,
  PoolResponse,
  RequestReceipt,
  RwaDetail,
  RwaListItem,
  RwaToken,
} from "./types";

const DEFAULT_BASE_URL = "https://pro-api.coingecko.com/api/v3";
const REQUEST_TIMEOUT_MS = 15_000;

export class CoinGeckoRequestError extends Error {
  receipt: RequestReceipt;

  constructor(message: string, receipt: RequestReceipt) {
    super(message);
    this.name = "CoinGeckoRequestError";
    this.receipt = receipt;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim() === "") throw new Error(`Unsupported or missing string field: ${field}`);
  return value;
}

function sanitizeJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitizeJson);
  if (isRecord(value)) {
    const output: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value)) {
      if (/api[-_]?key|authorization|x-cg/i.test(key)) output[key] = "<redacted>";
      else output[key] = sanitizeJson(child);
    }
    return output;
  }
  return value;
}

function configuredBaseUrl(): string {
  return (process.env.COINGECKO_BASE_URL ?? DEFAULT_BASE_URL).replace(/\/$/, "");
}

function authHeaderName(): string {
  return configuredBaseUrl().startsWith("https://api.coingecko.com") ? "x-cg-demo-api-key" : "x-cg-pro-api-key";
}

function makeCurl(path: string, query?: Record<string, string | number | boolean>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) params.set(key, String(value));
  const suffix = params.size > 0 ? `?${params.toString()}` : "";
  return `curl --request GET --url "$COINGECKO_BASE_URL${path}${suffix}" --header "${authHeaderName()}: $COINGECKO_API_KEY"`;
}

interface FetchOptions {
  path: string;
  query?: Record<string, string | number | boolean>;
  purpose: RequestReceipt["purpose"];
  receiptId: string;
}

async function fetchCoinGecko<T>(options: FetchOptions): Promise<{ data: T; receipt: RequestReceipt }> {
  const apiKey = process.env.COINGECKO_API_KEY;
  if (!apiKey) throw new Error("COINGECKO_API_KEY is not configured on the server.");

  const baseUrl = configuredBaseUrl();
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(options.query ?? {})) params.set(key, String(value));
  const url = `${baseUrl}${options.path}${params.size ? `?${params}` : ""}`;
  const started = Date.now();
  const receipt: RequestReceipt = {
    id: options.receiptId,
    purpose: options.purpose,
    endpointPath: options.path,
    query: options.query,
    httpStatus: null,
    requestTimestamp: new Date().toISOString(),
    durationMs: 0,
    curl: makeCurl(options.path, options.query),
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: "GET",
      headers: {
        accept: "application/json",
        [authHeaderName()]: apiKey,
      },
      cache: "no-store",
      signal: controller.signal,
    });
    receipt.httpStatus = response.status;
    const text = await response.text();
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = { unparsedBody: text.slice(0, 1000) };
    }
    receipt.raw = sanitizeJson(body);
    receipt.durationMs = Date.now() - started;
    if (!response.ok) {
      const message = isRecord(body) && isRecord(body.status) && typeof body.status.error_message === "string"
        ? body.status.error_message
        : `CoinGecko returned HTTP ${response.status}`;
      receipt.error = message;
      throw new CoinGeckoRequestError(message, receipt);
    }
    return { data: body as T, receipt };
  } catch (error) {
    receipt.durationMs = Date.now() - started;
    if (error instanceof CoinGeckoRequestError) throw error;
    const message = error instanceof Error && error.name === "AbortError"
      ? "CoinGecko request timed out"
      : error instanceof Error
        ? error.message
        : "Unknown CoinGecko request failure";
    receipt.error = message;
    throw new CoinGeckoRequestError(message, receipt);
  } finally {
    clearTimeout(timeout);
  }
}

export function validateRwaList(value: unknown): RwaListItem[] {
  if (!Array.isArray(value)) throw new Error("Unsupported /rwas/list response: expected an array.");
  return value.map((item, index) => {
    if (!isRecord(item)) throw new Error(`Unsupported /rwas/list item at index ${index}.`);
    return {
      id: requireString(item.id, `id at index ${index}`),
      symbol: requireString(item.symbol, `symbol at index ${index}`),
      name: requireString(item.name, `name at index ${index}`),
      asset_type: requireString(item.asset_type, `asset_type at index ${index}`),
    };
  });
}

export function validateRwaDetail(value: unknown): RwaDetail {
  if (!isRecord(value)) throw new Error("Unsupported /rwas/{id} response: expected an object.");
  const tokens = value.tokens === undefined ? undefined : value.tokens;
  if (tokens !== undefined && !Array.isArray(tokens)) throw new Error("Unsupported /rwas/{id} response: tokens is not an array.");
  if (Array.isArray(tokens)) {
    for (const [index, token] of tokens.entries()) {
      if (!isRecord(token)) throw new Error(`Unsupported token entry at index ${index}.`);
      if (token.platforms !== undefined && !isRecord(token.platforms)) throw new Error(`Unsupported token platforms at index ${index}.`);
      if (token.issuer_details !== undefined && !isRecord(token.issuer_details)) throw new Error(`Unsupported issuer details at index ${index}.`);
    }
  }
  return {
    ...(value as RwaDetail),
    id: requireString(value.id, "id"),
    symbol: requireString(value.symbol, "symbol"),
    name: requireString(value.name, "name"),
    asset_type: requireString(value.asset_type, "asset_type"),
    tokens: tokens as RwaToken[] | undefined,
  };
}

export function validatePoolResponse(value: unknown): Required<Pick<PoolResponse, "data">> & Pick<PoolResponse, "included"> {
  if (!isRecord(value)) throw new Error("Unsupported pools response: expected an object.");
  if (!Array.isArray(value.data)) throw new Error("Unsupported pools response: data is not an array.");
  for (const [index, pool] of value.data.entries()) {
    if (!isRecord(pool)) throw new Error(`Unsupported pool entry at index ${index}.`);
    if (pool.attributes !== undefined && !isRecord(pool.attributes)) throw new Error(`Unsupported pool attributes at index ${index}.`);
  }
  if (value.included !== undefined && !Array.isArray(value.included)) throw new Error("Unsupported pools response: included is not an array.");
  return value as Required<Pick<PoolResponse, "data">> & Pick<PoolResponse, "included">;
}

function numberOrNull(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function relationshipId(pool: PoolResource, relationship: string): string | null {
  const rel = pool.relationships?.[relationship];
  if (!isRecord(rel) || !isRecord(rel.data) || typeof rel.data.id !== "string") return null;
  return rel.data.id;
}

function includedName(included: IncludedResource[] | undefined, type: string, id: string | null): string | null {
  if (!id || !included) return null;
  const match = included.find((item) => item.type === type && item.id === id);
  return typeof match?.attributes?.name === "string" ? match.attributes.name : null;
}

export function normalizePools(response: ReturnType<typeof validatePoolResponse>): PoolObservation[] {
  return response.data.map((pool) => {
    const attributes = pool.attributes ?? {};
    const dexId = relationshipId(pool, "dex");
    return {
      address: typeof attributes.address === "string" ? attributes.address : null,
      name: typeof attributes.name === "string" ? attributes.name : null,
      dex: includedName(response.included, "dex", dexId) ?? dexId,
      priceUsd: numberOrNull(attributes.token_price_usd),
      reserveUsd: numberOrNull(attributes.reserve_in_usd),
      volume24hUsd: numberOrNull(attributes.volume_usd && isRecord(attributes.volume_usd) ? attributes.volume_usd.h24 : null),
      poolCreatedAt: typeof attributes.pool_created_at === "string" ? attributes.pool_created_at : null,
      raw: sanitizeJson(pool) as PoolResource,
    };
  });
}

export async function fetchRwaList(): Promise<{ data: RwaListItem[]; receipt: RequestReceipt }> {
  const result = await fetchCoinGecko<unknown>({
    path: "/rwas/list",
    purpose: "rwa_list",
    receiptId: "rwa-list",
  });
  try {
    return { data: validateRwaList(result.data), receipt: result.receipt };
  } catch (error) {
    throw new CoinGeckoRequestError(error instanceof Error ? error.message : "Unsupported RWA list response", result.receipt);
  }
}

export async function fetchRwaDetail(id: string): Promise<{ data: RwaDetail; receipt: RequestReceipt }> {
  const result = await fetchCoinGecko<unknown>({
    path: `/rwas/${encodeURIComponent(id)}`,
    query: { tokens: true, tokenized_market_data: true },
    purpose: "rwa_detail",
    receiptId: `rwa-detail-${id}`,
  });
  try {
    return { data: validateRwaDetail(result.data), receipt: result.receipt };
  } catch (error) {
    throw new CoinGeckoRequestError(error instanceof Error ? error.message : "Unsupported RWA detail response", result.receipt);
  }
}

export async function fetchSolanaPools(tokenAddress: string, coinId: string): Promise<{ data: ReturnType<typeof validatePoolResponse>; pools: PoolObservation[]; receipt: RequestReceipt }> {
  const result = await fetchCoinGecko<unknown>({
    path: `/onchain/networks/solana/tokens/${encodeURIComponent(tokenAddress)}/pools`,
    query: {
      include: "base_token,quote_token,dex",
      page: 1,
      sort: "h24_volume_usd_liquidity_desc",
    },
    purpose: "solana_pools",
    receiptId: `solana-pools-${coinId}`,
  });
  try {
    const validated = validatePoolResponse(result.data);
    return { data: validated, pools: normalizePools(validated), receipt: result.receipt };
  } catch (error) {
    throw new CoinGeckoRequestError(error instanceof Error ? error.message : "Unsupported Solana pools response", result.receipt);
  }
}

function tokenKey(token: RwaToken, index: number): string {
  return token.id ?? token.symbol ?? token.name ?? `token-${index}`;
}

function errorReceipt(error: unknown, fallbackReceipt: RequestReceipt): RequestReceipt {
  if (error instanceof CoinGeckoRequestError) return error.receipt;
  return { ...fallbackReceipt, error: error instanceof Error ? error.message : "Unknown error" };
}

export async function buildRwaAnalysis(rwaId: string): Promise<AnalysisResponse> {
  const detailResult = await fetchRwaDetail(rwaId);
  const detail = detailResult.data;
  const tokens = detail.tokens ?? [];
  const poolResults = new Map<string, WrapperPoolResult>();

  await Promise.all(tokens.map(async (token, index) => {
    const key = tokenKey(token, index);
    const mint = typeof token.platforms?.solana === "string" ? token.platforms.solana : null;
    if (!mint) return;
    const coinId = token.id ?? key;
    const fallback: RequestReceipt = {
      id: `solana-pools-${coinId}`,
      purpose: "solana_pools",
      endpointPath: `/onchain/networks/solana/tokens/${mint}/pools`,
      query: { include: "base_token,quote_token,dex", page: 1, sort: "h24_volume_usd_liquidity_desc" },
      httpStatus: null,
      requestTimestamp: new Date().toISOString(),
      durationMs: 0,
      curl: makeCurl(`/onchain/networks/solana/tokens/${mint}/pools`, { include: "base_token,quote_token,dex", page: 1, sort: "h24_volume_usd_liquidity_desc" }),
    };
    try {
      const result = await fetchSolanaPools(mint, coinId);
      poolResults.set(key, { ok: true, pools: result.pools, receipt: result.receipt });
    } catch (error) {
      poolResults.set(key, {
        ok: false,
        error: error instanceof Error ? error.message : "Unknown pool request failure",
        receipt: errorReceipt(error, fallback),
      });
    }
  }));

  const computation = analyzeWrappers({
    rwaId,
    tokens,
    poolResults,
    thresholds: DEFAULT_THRESHOLDS,
  });

  const poolReceipts = Array.from(poolResults.values()).map((result) => result.receipt);
  const apiErrorCount = computation.wrappers.filter((row) => row.status === "API_ERROR").length;

  return {
    generatedAt: new Date().toISOString(),
    rwa: {
      id: detail.id,
      symbol: detail.symbol,
      name: detail.name,
      assetType: detail.asset_type,
    },
    thresholds: DEFAULT_THRESHOLDS,
    solanaWrappersFound: computation.wrappers.filter((row) => row.solanaMint).length,
    wrappersEligibleForComparison: computation.eligibleForComparisonCount,
    referencePriceUsd: computation.referencePriceUsd,
    spreadBps: computation.spreadBps,
    verdict: computation.verdict,
    verdictExplanation: computation.verdictExplanation,
    partial: apiErrorCount > 0,
    wrappers: computation.wrappers,
    receipts: [detailResult.receipt, ...poolReceipts],
    limitations: [
      "CoinGecko returns ranked top pools, not guaranteed complete pool coverage.",
      "Primary pool reserve is the selected pool's reserve, not total token liquidity.",
      "Possible unit mismatches are flagged but never automatically corrected.",
      "Results are deterministic market observations, not financial advice or arbitrage guarantees.",
    ],
  };
}

import { analyzeWrappers, DEFAULT_THRESHOLDS, finiteNumber, solanaMintOf, type WrapperPoolResult } from "./analysis";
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
    this.receipt = { ...receipt, error: message };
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

interface FetchOptions {
  path: string;
  query?: Record<string, string | number | boolean>;
  purpose: RequestReceipt["purpose"];
  receiptId: string;
}

async function fetchCoinGecko(options: FetchOptions): Promise<{ data: unknown; receipt: RequestReceipt }> {
  const apiKey = process.env.COINGECKO_API_KEY;
  if (!apiKey) throw new Error("COINGECKO_API_KEY is not configured on the server.");

  const baseUrl = configuredBaseUrl();
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(options.query ?? {})) params.set(key, String(value));
  const path = `${options.path}${params.size ? `?${params}` : ""}`;
  const started = Date.now();
  const receipt: RequestReceipt = {
    id: options.receiptId,
    purpose: options.purpose,
    endpointPath: options.path,
    query: options.query,
    httpStatus: null,
    requestTimestamp: new Date().toISOString(),
    durationMs: 0,
    curl: `curl --request GET --url "$COINGECKO_BASE_URL${path}" --header "${authHeaderName()}: $COINGECKO_API_KEY"`,
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(baseUrl + path, {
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
    return { data: body, receipt };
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
      for (const field of ["id", "name", "symbol"]) {
        if (token[field] != null && typeof token[field] !== "string") throw new Error(`Unsupported token ${field} at index ${index}.`);
      }
      if (isRecord(token.issuer_details)) {
        for (const field of ["id", "name"]) {
          const label = token.issuer_details[field];
          if (label != null && typeof label !== "string") throw new Error(`Unsupported issuer ${field} at index ${index}.`);
        }
      }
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
      priceUsd: finiteNumber(attributes.token_price_usd),
      reserveUsd: finiteNumber(attributes.reserve_in_usd),
      volume24hUsd: finiteNumber(attributes.volume_usd?.h24),
      poolCreatedAt: typeof attributes.pool_created_at === "string" ? attributes.pool_created_at : null,
      raw: sanitizeJson(pool) as PoolResource,
    };
  });
}

export async function fetchRwaList(): Promise<{ data: RwaListItem[]; receipt: RequestReceipt }> {
  const result = await fetchCoinGecko({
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
  const result = await fetchCoinGecko({
    path: `/rwas/${encodeURIComponent(id)}`,
    query: { tokens: true, tokenized_market_data: true },
    purpose: "rwa_detail",
    receiptId: `rwa-detail-${id}`,
  });
  try {
    const data = validateRwaDetail(result.data);
    if (data.id !== id) throw new Error("CoinGecko returned a different underlying asset.");
    return { data, receipt: result.receipt };
  } catch (error) {
    throw new CoinGeckoRequestError(error instanceof Error ? error.message : "Unsupported RWA detail response", result.receipt);
  }
}

export async function fetchSolanaPools(tokenAddress: string, coinId: string): Promise<{ data: ReturnType<typeof validatePoolResponse>; pools: PoolObservation[]; receipt: RequestReceipt }> {
  const result = await fetchCoinGecko({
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

async function fetchCloses(pool: string, mint: string, end: number) {
  const { data, receipt } = await fetchCoinGecko({
    path: `/onchain/networks/solana/pools/${encodeURIComponent(pool)}/ohlcv/hour`,
    query: { token: mint, currency: "usd", aggregate: 1, limit: 24, before_timestamp: end - 1, include_empty_intervals: false },
    purpose: "pool_history", receiptId: `history-${mint}`,
  });
  const resource = isRecord(data) && isRecord(data.data) ? data.data : null;
  const candles = isRecord(resource?.attributes) ? resource.attributes.ohlcv_list : null;
  if (!Array.isArray(candles)) throw new CoinGeckoRequestError("Missing hourly candle data.", receipt);
  const prices: Record<number, number> = {};
  for (const candle of candles) {
    if (!Array.isArray(candle)) continue;
    const time = finiteNumber(candle[0]), close = finiteNumber(candle[4]);
    if (time === null || time % 3600 || time >= end || time < end - 86400) continue;
    if (close !== null && close > 0 && (finiteNumber(candle[5]) ?? 0) > 0) prices[time] = close;
  }
  return { prices, receipt };
}

export async function buildRwaAnalysis(rwaId: string, history = false): Promise<AnalysisResponse> {
  const detailResult = await fetchRwaDetail(rwaId);
  const detail = detailResult.data;
  const tokens = detail.tokens ?? [];
  const poolResults = new Map<string, WrapperPoolResult>();

  const mints = new Map<string, string>();
  for (const token of tokens) {
    const mint = solanaMintOf(token);
    if (mint && !mints.has(mint)) mints.set(mint, token.id ?? mint);
  }
  await Promise.all(Array.from(mints, async ([mint, coinId]) => {
    const key = `solana:${mint}`;
    try {
      const result = await fetchSolanaPools(mint, coinId);
      poolResults.set(key, { ok: true, pools: result.pools, receipt: result.receipt });
    } catch (error) {
      if (!(error instanceof CoinGeckoRequestError)) throw error;
      poolResults.set(key, { ok: false, error: error.message, receipt: error.receipt });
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
  const generatedAt = new Date().toISOString();
  const hourlyCloses: AnalysisResponse["hourlyCloses"] = history ? {} : undefined;
  if (hourlyCloses) {
    const end = Math.floor(Date.parse(generatedAt) / 3600000) * 3600;
    // Include candidates below today's default thresholds so simulations stay local.
    await Promise.all(computation.wrappers.map(async row => {
      const { primaryPoolAddress, solanaMint } = row;
      if (!primaryPoolAddress || !solanaMint || row.volume24hUsd === null) return;
      try {
        const { prices, receipt } = await fetchCloses(primaryPoolAddress, solanaMint, end);
        hourlyCloses[solanaMint] = prices;
        row.receipts.push(receipt);
      } catch (error) {
        if (!(error instanceof CoinGeckoRequestError)) throw error;
        row.receipts.push(error.receipt);
      }
    }));
  }

  return {
    generatedAt, hourlyCloses,
    rwa: {
      id: detail.id,
      symbol: detail.symbol,
      name: detail.name,
      assetType: detail.asset_type,
    },
    thresholds: DEFAULT_THRESHOLDS,
    solanaWrappersFound: mints.size,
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

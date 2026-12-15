import { describe, expect, it } from "vitest";
import {
  analyzeWrappers,
  detectPossibleUnitMismatch,
  deviationBps,
  median,
  selectPrimaryPool,
  type WrapperPoolResult,
} from "@/lib/analysis";
import type { PoolObservation, RequestReceipt, RwaToken } from "@/lib/types";
import { validateRwaDetail } from "@/lib/coingecko";

function receipt(id = "receipt"): RequestReceipt {
  return {
    id,
    purpose: "solana_pools",
    endpointPath: "/onchain/networks/solana/tokens/mint/pools",
    query: { include: "base_token,quote_token,dex", page: 1, sort: "h24_volume_usd_liquidity_desc" },
    httpStatus: 200,
    requestTimestamp: "2026-12-15T00:00:00.000Z",
    durationMs: 12,
    curl: "curl --header \"x-cg-pro-api-key: $COINGECKO_API_KEY\"",
    raw: { data: [] },
  };
}

function pool(overrides: Partial<PoolObservation> = {}): PoolObservation {
  return {
    address: "pool-address",
    name: "WRAPPER / USDC",
    dex: "Example DEX",
    priceUsd: 100,
    reserveUsd: 100_000,
    volume24hUsd: 50_000,
    poolCreatedAt: "2026-01-01T00:00:00Z",
    raw: {},
    ...overrides,
  };
}

function token(id: string, solanaMint: string | null = `${id}-mint`): RwaToken {
  return {
    id,
    symbol: id.toUpperCase(),
    name: `${id} wrapper`,
    platforms: solanaMint ? { solana: solanaMint } : { ethereum: "0x123" },
    issuer_details: { id: `${id}-issuer`, name: `${id} issuer` },
  };
}

function success(pools: PoolObservation[]): WrapperPoolResult {
  return { ok: true, pools, receipt: receipt() };
}

function failure(): WrapperPoolResult {
  return { ok: false, error: "upstream failed", receipt: { ...receipt("failed"), httpStatus: 500, error: "upstream failed" } };
}

function run(tokens: RwaToken[], poolResults: Map<string, WrapperPoolResult>) {
  return analyzeWrappers({ rwaId: "gold", tokens, poolResults });
}

describe("deterministic numeric helpers", () => {
  it("calculates medians for odd counts", () => {
    expect(median([3, 1, 2])).toBe(2);
  });

  it("calculates medians for even counts", () => {
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });

  it("calculates positive and negative basis-point deviations", () => {
    expect(deviationBps(101, 100)).toBeCloseTo(100);
    expect(deviationBps(99, 100)).toBeCloseTo(-100);
  });
});

describe("pool selection and wrapper statuses", () => {
  it("selects the primary pool by highest valid reserve", () => {
    const selected = selectPrimaryPool([
      pool({ address: "low", reserveUsd: 60_000 }),
      pool({ address: "missing-reserve", reserveUsd: null }),
      pool({ address: "high", reserveUsd: 120_000 }),
    ]);
    expect(selected?.address).toBe("high");
  });

  it("marks a wrapper with no Solana contract as NO_SOLANA_MINT", () => {
    const result = run([token("ethonly", null)], new Map());
    expect(result.wrappers[0].status).toBe("NO_SOLANA_MINT");
  });

  it("marks a wrapper with no pools as NO_SOLANA_POOLS", () => {
    const result = run([token("alpha")], new Map([["alpha", success([])]]));
    expect(result.wrappers[0].status).toBe("NO_SOLANA_POOLS");
  });

  it("rejects missing prices without converting them to zero", () => {
    const result = run([token("alpha")], new Map([["alpha", success([pool({ priceUsd: null })])]]));
    expect(result.wrappers[0].status).toBe("MISSING_PRICE");
    expect(result.wrappers[0].observedPriceUsd).toBeNull();
  });

  it("rejects zero and negative prices", () => {
    for (const priceUsd of [0, -1]) {
      const result = run([token("alpha")], new Map([["alpha", success([pool({ priceUsd })])]]));
      expect(result.wrappers[0].status).toBe("MISSING_PRICE");
    }
  });

  it("handles null reserve as missing liquidity", () => {
    const result = run([token("alpha")], new Map([["alpha", success([pool({ reserveUsd: null })])]]));
    expect(result.wrappers[0].status).toBe("MISSING_LIQUIDITY");
  });

  it("handles null volume as missing liquidity", () => {
    const result = run([token("alpha")], new Map([["alpha", success([pool({ volume24hUsd: null })])]]));
    expect(result.wrappers[0].status).toBe("MISSING_LIQUIDITY");
  });
});

describe("reference, outliers, ratios, and verdicts", () => {
  it("detects a possible gram/ounce ratio", () => {
    expect(detectPossibleUnitMismatch(3110.35, 100)).toBe(31.1035);
  });

  it("detects a possible multi-share ratio", () => {
    expect(detectPossibleUnitMismatch(400, 100)).toBe(4);
  });

  it("detects a possible simple fractional-share ratio", () => {
    expect(detectPossibleUnitMismatch(125, 100)).toBe(1.25);
  });

  it("flags a possible unit mismatch and excludes it from the reference", () => {
    const result = run(
      [token("a"), token("b"), token("mismatch")],
      new Map([
        ["a", success([pool({ priceUsd: 100 })])],
        ["b", success([pool({ priceUsd: 101 })])],
        ["mismatch", success([pool({ priceUsd: 403 })])],
      ]),
    );
    const mismatch = result.wrappers.find((row) => row.coinId === "mismatch");
    expect(mismatch?.status).toBe("POSSIBLE_UNIT_MISMATCH");
    expect(mismatch?.calculation.includedInReference).toBe(false);
    expect(result.verdict).toBe("REVIEW_REQUIRED");
  });

  it("flags and excludes a substantial price outlier", () => {
    const result = run(
      [token("a"), token("b"), token("outlier")],
      new Map([
        ["a", success([pool({ priceUsd: 100 })])],
        ["b", success([pool({ priceUsd: 101 })])],
        ["outlier", success([pool({ priceUsd: 107 })])],
      ]),
    );
    const outlier = result.wrappers.find((row) => row.coinId === "outlier");
    expect(outlier?.status).toBe("PRICE_OUTLIER");
    expect(result.referencePriceUsd).toBeCloseTo(100.5);
  });

  it("returns INSUFFICIENT_DATA when fewer than two comparable wrappers remain", () => {
    const result = run(
      [token("a"), token("b", null)],
      new Map([["a", success([pool({ priceUsd: 100 })])]]),
    );
    expect(result.verdict).toBe("INSUFFICIENT_DATA");
  });

  it("returns NO_CLEAR_SPREAD when spread is below threshold", () => {
    const result = run(
      [token("a"), token("b")],
      new Map([
        ["a", success([pool({ priceUsd: 100 })])],
        ["b", success([pool({ priceUsd: 100.1 })])],
      ]),
    );
    expect(result.verdict).toBe("NO_CLEAR_SPREAD");
    expect(result.spreadBps).toBeCloseTo(10);
  });

  it("returns COMPARABLE_SPREAD when spread meets the threshold", () => {
    const result = run(
      [token("a"), token("b")],
      new Map([
        ["a", success([pool({ priceUsd: 100 })])],
        ["b", success([pool({ priceUsd: 101 })])],
      ]),
    );
    expect(result.verdict).toBe("COMPARABLE_SPREAD");
    expect(result.spreadBps).toBeCloseTo(99.5025, 3);
  });

  it("preserves successful wrapper results when another pool request fails", () => {
    const result = run(
      [token("bad"), token("a"), token("b")],
      new Map([
        ["bad", failure()],
        ["a", success([pool({ priceUsd: 100 })])],
        ["b", success([pool({ priceUsd: 101 })])],
      ]),
    );
    expect(result.wrappers.find((row) => row.coinId === "bad")?.status).toBe("API_ERROR");
    expect(result.wrappers.find((row) => row.coinId === "a")?.status).toBe("ELIGIBLE");
    expect(result.wrappers.find((row) => row.coinId === "b")?.status).toBe("ELIGIBLE");
    expect(result.verdict).toBe("REVIEW_REQUIRED");
  });
});

describe("response validation", () => {
  it("fails safely when a token entry has an unsupported shape", () => {
    expect(() => validateRwaDetail({
      id: "gold",
      symbol: "xau",
      name: "Gold",
      asset_type: "commodity",
      tokens: [null],
    })).toThrow(/Unsupported token entry/);
  });

  it("fails safely when token platforms are not objects", () => {
    expect(() => validateRwaDetail({
      id: "gold",
      symbol: "xau",
      name: "Gold",
      asset_type: "commodity",
      tokens: [{ id: "bad", platforms: "solana" }],
    })).toThrow(/Unsupported token platforms/);
  });
});

describe("receipt integrity", () => {
  it("does not serialize a real API key into receipts", () => {
    const serialized = JSON.stringify(receipt());
    expect(serialized).toContain("$COINGECKO_API_KEY");
    expect(serialized).not.toContain("cg-live-secret");
    expect(serialized).not.toMatch(/x-cg-pro-api-key[^$]*[A-Za-z0-9]{20,}/);
  });
});

import { afterEach, expect, it, vi } from "vitest";
import { DEFAULT_THRESHOLDS, simulate } from "@/lib/analysis";
import { buildRwaAnalysis } from "@/lib/coingecko";
import { hourlySpreads } from "@/lib/history";
import { summarize } from "@/lib/insights";

const end = Date.parse("2026-12-15T20:00:00Z") / 1000;

function setup(failed = false, thirdPrice = 404) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime((end + 1234) * 1000);
  vi.stubEnv("COINGECKO_API_KEY", "test-key");
  const calls = vi.fn(async (path: string) => {
    const url = new URL(path);
    const mints = ["aa", "bb", "cc", "dd"];
    if (url.pathname.endsWith("/rwas/gold")) return Response.json({
      id: "gold", name: "Gold", symbol: "xau", asset_type: "commodity",
      tokens: [...mints.map(symbol => ({ symbol, platforms: { solana: symbol } })), { symbol: "offchain" }],
    });
    if (url.pathname.endsWith("/ohlcv/hour")) {
      const mint = url.searchParams.get("token");
      if (failed && mint === "bb") return Response.json({}, { status: 429 });
      return Response.json({ data: { attributes: { ohlcv_list: [
        [end, 1, 1, 1, 90, 10],
        [end - 3600, 1, 1, 1, mint === "aa" ? 99 : 101, 10],
        [end - 7200, 1, 1, 1, 103, mint === "bb" ? 0 : 10],
        [end - 10800, 1, 1, 1, mint === "aa" ? null : 100, 30],
        [end - 86400, 1, 1, 1, 123, 10],
        [end - 90000, 1, 1, 1, 100, 10],
      ] } } });
    }
    const mint = url.pathname.split("/").at(-2)!;
    const index = mints.indexOf(mint);
    return Response.json({ data: mint === "dd" ? [] : [{ attributes: {
      address: `pool-${mint}`, token_price_usd: [100, 101, thirdPrice][index],
      reserve_in_usd: [90000, 110000, 110000][index], volume_usd: { h24: [60000, 40000, 4000][index] },
    } }] });
  });
  vi.stubGlobal("fetch", calls);
  return calls;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("counts only Solana mints, not all listings, and names the observed extremes", async () => {
  const calls = setup();
  const data = await buildRwaAnalysis("gold");
  expect(calls).toHaveBeenCalledTimes(5);
  expect(summarize(data)).toMatchObject({
    coverage: "2 of 4 Solana mints eligible", breakdown: "Below threshold: 1 · No pools: 1",
    pair: "AA  /  BB", insight: expect.stringContaining("BB has the highest"),
  });
});

it("recalculates the median and unit checks locally, preserving the original snapshot", async () => {
  const calls = setup();
  const data = await buildRwaAnalysis("gold");
  const relaxed = simulate(data, { ...DEFAULT_THRESHOLDS, minVolume24hUsd: 1000 });
  expect(relaxed.verdict).toBe("REVIEW_REQUIRED");
  expect(relaxed.wrappers[2].status).toBe("POSSIBLE_UNIT_MISMATCH");
  expect(relaxed.referencePriceUsd).toBe(100.5);
  expect(summarize(relaxed).rules).toContain("Custom");
  const strict = simulate(relaxed, { ...DEFAULT_THRESHOLDS, minReserveUsd: 100000, minVolume24hUsd: 50000 });
  expect(strict.spreadBps).toBeNull();
  expect(strict.referencePriceUsd).toBeNull();
  expect(strict.wrappers[0].deviationBps).toBeNull();
  expect(strict.wrappers[3].status).toBe("NO_SOLANA_POOLS");
  expect(summarize(strict).coverage).toBe("0 of 4 Solana mints eligible");
  expect(simulate(strict, DEFAULT_THRESHOLDS)).toEqual(data);
  expect(data.wrappers[2].status).toBe("BELOW_THRESHOLD");
  expect(calls).toHaveBeenCalledTimes(5);
});

it("distinguishes an outlier from a four-share match outside the 0.8% tolerance", async () => {
  setup(false, 400);
  const relaxed = simulate(await buildRwaAnalysis("gold"), { ...DEFAULT_THRESHOLDS, minVolume24hUsd: 1000 });
  expect(relaxed.wrappers[2].calculation.preliminaryMedianPriceUsd).toBe(101);
  expect(relaxed.wrappers[2].status).toBe("PRICE_OUTLIER");
});

it("uses mint-specific USD closes over the previous 24 complete hours, never forward filling", async () => {
  setup();
  const data = await buildRwaAnalysis("gold", true);
  const receipt = data.wrappers[0].receipts[1];
  expect(receipt.endpointPath).toBe("/onchain/networks/solana/pools/pool-aa/ohlcv/hour");
  expect(receipt.query).toMatchObject({ token: "aa", currency: "usd", before_timestamp: end - 1, include_empty_intervals: false });
  expect(data.hourlyCloses?.aa).not.toHaveProperty(String(end));
  expect(data.hourlyCloses?.aa).not.toHaveProperty(String(end - 90000));
  const points = hourlySpreads(data);
  expect(points).toHaveLength(24);
  expect(points[0]).toEqual({ time: end - 86400, bps: 0 });
  expect(points[23]).toEqual({ time: end - 3600, bps: 200 });
  expect(points.filter(p => p.bps === null)).toHaveLength(22);
  expect(hourlySpreads(simulate(data, { ...DEFAULT_THRESHOLDS, minReserveUsd: 100000 })).every(p => p.bps === null)).toBe(true);
});

it("keeps the current verdict when one history request fails and refuses a partial history", async () => {
  setup(true);
  const data = await buildRwaAnalysis("gold", true);
  expect(data.wrappers[1].receipts[1].httpStatus).toBe(429);
  expect(data.verdict).toBe("COMPARABLE_SPREAD");
  expect(hourlySpreads(data).every(p => p.bps === null)).toBe(true);
});

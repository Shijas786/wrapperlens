import "dotenv/config";
import { writeFile } from "node:fs/promises";
import { fetchRwaDetail, fetchRwaList, fetchSolanaPools } from "../lib/coingecko";
import { solanaMintOf } from "../lib/analysis";

const CANDIDATE_IDS = [
  "gold",
  "silver",
  "nvidia",
  "apple",
  "tesla",
  "microsoft",
  "spdr-s-p-500-etf-trust",
  "spdr-gold-shares",
  "ishares-gold-trust",
  "ishares-silver-trust",
  "amazon",
  "broadcom",
];

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function main() {
  if (!process.env.COINGECKO_API_KEY) {
    throw new Error("COINGECKO_API_KEY is required for discovery. Use a local environment variable; never commit it.");
  }

  const list = await fetchRwaList();
  const available = new Set(list.data.map((item) => item.id));
  const candidates = CANDIDATE_IDS.filter((id) => available.has(id));
  const missingCandidates = CANDIDATE_IDS.filter((id) => !available.has(id));

  const assetResults = [];
  for (const id of candidates) {
    const assetRecord: Record<string, unknown> = { id };
    try {
      const detail = await fetchRwaDetail(id);
      const tokens = detail.data.tokens ?? [];
      const solanaTokens = tokens.flatMap((token) => {
        const solanaMint = solanaMintOf(token);
        if (!solanaMint) return [];
        return [{
          coinId: token.id ?? null,
          symbol: token.symbol ?? null,
          name: token.name ?? null,
          issuer: token.issuer_details?.name ?? null,
          solanaMint,
        }];
      });

      const poolChecks = [];
      const checked = new Set<string>();
      for (const token of solanaTokens) {
        if (checked.has(token.solanaMint)) continue;
        checked.add(token.solanaMint);
        try {
          const pools = await fetchSolanaPools(token.solanaMint, token.coinId ?? token.solanaMint);
          poolChecks.push({
            coinId: token.coinId,
            symbol: token.symbol,
            solanaMint: token.solanaMint,
            httpStatus: pools.receipt.httpStatus,
            poolCount: pools.pools.length,
            usablePricePoolCount: pools.pools.filter((pool) => pool.priceUsd !== null && pool.priceUsd > 0).length,
            topPool: pools.pools[0]
              ? {
                  address: pools.pools[0].address,
                  name: pools.pools[0].name,
                  dex: pools.pools[0].dex,
                  priceUsd: pools.pools[0].priceUsd,
                  reserveUsd: pools.pools[0].reserveUsd,
                  volume24hUsd: pools.pools[0].volume24hUsd,
                }
              : null,
          });
        } catch (error) {
          poolChecks.push({ coinId: token.coinId, symbol: token.symbol, error: errorMessage(error) });
        }
      }

      assetRecord.status = "ok";
      assetRecord.httpStatus = detail.receipt.httpStatus;
      assetRecord.tokenCount = tokens.length;
      assetRecord.solanaTokenCount = solanaTokens.length;
      assetRecord.solanaTokens = solanaTokens;
      assetRecord.poolChecks = poolChecks;
      assetRecord.usableSolanaWrapperCount = poolChecks.filter((check) => (check.usablePricePoolCount ?? 0) > 0).length;
    } catch (error) {
      assetRecord.status = "error";
      assetRecord.error = errorMessage(error);
    }
    assetResults.push(assetRecord);
  }

  const verifiedAssets = assetResults
    .filter((asset) => ((asset.usableSolanaWrapperCount as number | undefined) ?? 0) >= 2)
    .map((asset) => asset.id);

  const output = {
    generatedAt: new Date().toISOString(),
    credentialHandling: "No API key is included in this file. Requests used server-side header authentication.",
    endpoints: [
      "GET /rwas/list",
      "GET /rwas/{id}?tokens=true&tokenized_market_data=true",
      "GET /onchain/networks/solana/tokens/{token_address}/pools?include=base_token,quote_token,dex&page=1&sort=h24_volume_usd_liquidity_desc",
    ],
    rwaList: {
      httpStatus: list.receipt.httpStatus,
      count: list.data.length,
      requestTimestamp: list.receipt.requestTimestamp,
    },
    candidateIds: candidates,
    missingCandidates,
    assetResults,
    verifiedAssets,
    note: "Verified assets have two or more distinct Solana mints with a positive pool price. This does not establish comparison eligibility or liquidity.",
  };

  await writeFile(new URL("../evidence/discovery.json", import.meta.url), `${JSON.stringify(output, null, 2)}\n`);
  console.log(`Wrote evidence/discovery.json. Verified assets with at least two usable Solana wrappers: ${verifiedAssets.join(", ") || "none"}`);
}

main().catch((error) => {
  console.error(errorMessage(error));
  process.exitCode = 1;
});

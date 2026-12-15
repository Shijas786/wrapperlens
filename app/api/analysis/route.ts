import { NextRequest, NextResponse } from "next/server";
import { buildRwaAnalysis, CoinGeckoRequestError } from "@/lib/coingecko";
import { DEFAULT_RWA_ID, VERIFIED_RWA_IDS } from "@/lib/config";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const rwaId = request.nextUrl.searchParams.get("rwaId") ?? DEFAULT_RWA_ID;
  if (!/^[a-z0-9-]{1,100}$/.test(rwaId)) {
    return NextResponse.json({ error: "Invalid RWA id" }, { status: 400 });
  }
  if (!VERIFIED_RWA_IDS.includes(rwaId as (typeof VERIFIED_RWA_IDS)[number])) {
    return NextResponse.json({ error: "RWA is not in the verified selector set" }, { status: 400 });
  }

  try {
    const analysis = await buildRwaAnalysis(rwaId, request.nextUrl.searchParams.get("history") === "1");
    return NextResponse.json(analysis, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof CoinGeckoRequestError && error.receipt.httpStatus === 429) {
      return NextResponse.json(
        { error: "CoinGecko rate limit reached", detail: "Wait for the rate-limit window to reset, then retry. No cached or fabricated market data was substituted." },
        { status: 429 },
      );
    }
    const message = error instanceof Error ? error.message : "Unable to build analysis.";
    const status = message.includes("COINGECKO_API_KEY") ? 500 : 502;
    return NextResponse.json({ error: "CoinGecko analysis request failed", detail: message }, { status });
  }
}

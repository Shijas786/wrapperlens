import { NextResponse } from "next/server";
import { fetchRwaList, CoinGeckoRequestError } from "@/lib/coingecko";
import { VERIFIED_RWA_IDS } from "@/lib/config";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { data, receipt } = await fetchRwaList();
    const verified = new Set<string>(VERIFIED_RWA_IDS);
    const options = data.filter((item) => verified.has(item.id));
    return NextResponse.json(
      { data: options, receipt },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof CoinGeckoRequestError && error.receipt.httpStatus === 429) {
      return NextResponse.json(
        { error: "CoinGecko rate limit reached", detail: "Wait for the rate-limit window to reset, then retry." },
        { status: 429 },
      );
    }
    const message = error instanceof Error ? error.message : "Unable to load RWA list.";
    const status = message.includes("COINGECKO_API_KEY") ? 500 : 502;
    return NextResponse.json({ error: "CoinGecko RWA list request failed", detail: message }, { status });
  }
}

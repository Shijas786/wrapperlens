import { NextResponse } from "next/server";
import { fetchRwaList } from "@/lib/coingecko";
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
    const message = error instanceof Error ? error.message : "Unable to load RWA list.";
    const status = message.includes("COINGECKO_API_KEY") ? 500 : 502;
    return NextResponse.json({ error: "CoinGecko RWA list request failed", detail: message }, { status });
  }
}

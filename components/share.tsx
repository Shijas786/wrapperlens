import { useState } from "react";
import { spreadText, verdicts, type summarize } from "@/lib/insights";
import type { AnalysisResponse } from "@/lib/types";
import { formatUsd } from "./receipts";

type Summary = ReturnType<typeof summarize>;
const attribution = "Price data by CoinGecko · On-chain data by GeckoTerminal";

function download(a: AnalysisResponse, summary: Summary, reference: string, timestamp: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 675;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  const gradient = ctx.createLinearGradient(0, 0, 1100, 500);
  gradient.addColorStop(0, "#133635");
  gradient.addColorStop(1, "#0c121b");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const white = "#f0f5f8", muted = "#b2c5ce", mint = "#65e5be";
  const line = (value: string, x: number, y: number, size: number, color: string, width = 1070) => {
    ctx.font = `${size >= 30 ? 700 : 500} ${size}px system-ui, sans-serif`;
    ctx.fillStyle = color;
    ctx.fillText(value, x, y, width);
  };
  line("WrapperLens   /   Solana", 64, 72, 30, mint);
  line(timestamp, 800, 72, 23, muted, 340);
  line(a.rwa.name, 64, 166, 50, white);
  line(verdicts[a.verdict][0].toUpperCase(), 64, 229, 24, a.verdict === "COMPARABLE_SPREAD" ? mint : "#f6c878");
  line(spreadText(a), 64, 324, 78, white, 620);
  line("Median reference", 740, 258, 24, muted);
  line(reference, 740, 318, 42, white, 395);
  line(summary.sorted.length >= 2 && a.spreadBps !== 0 ? `Low / high: ${summary.pair}` : summary.pair, 64, 387, 32, mint);
  line(summary.coverage, 64, 448, 28, white);
  line(summary.breakdown, 64, 490, 24, muted);
  line(summary.rules, 64, 552, 25, white);
  ctx.fillStyle = "#374951";
  ctx.fillRect(64, 590, 1072, 1);
  line(attribution, 64, 636, 22, muted);
  const link = document.createElement("a");
  link.download = `wrapperlens-${a.rwa.id}-${a.generatedAt.slice(0, 10)}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}

export function Share({ analysis: a, summary }: { analysis: AnalysisResponse; summary: Summary }) {
  const [status, setStatus] = useState("");
  const reference = formatUsd(a.referencePriceUsd, 4);
  const timestamp = `${a.generatedAt.slice(0, 19).replace("T", " ")} UTC`;
  const text = [
    `WrapperLens · ${a.rwa.name} on Solana · ${timestamp}`,
    `${verdicts[a.verdict][0]}: ${spreadText(a)}. Median reference: ${reference}.`,
    summary.insight, summary.coverage, summary.breakdown, summary.rules, attribution,
  ].filter(Boolean).join("\n");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("Copied");
    } catch {
      setStatus("Copy manually");
    }
  }
  return (
    <div className="share">
      <span>{summary.rules}</span>
      <button type="button" onClick={copy}>Copy insight</button>
      <button type="button" onClick={() => {
        try { download(a, summary, reference, timestamp); setStatus("PNG prepared"); }
        catch { setStatus("PNG unavailable. Copy the insight instead."); }
      }}>Download PNG</button>
      {status && <small role="status">{status}</small>}
      {status === "Copy manually" && <textarea aria-label="Insight text" readOnly value={text} onFocus={event => event.target.select()} />}
    </div>
  );
}

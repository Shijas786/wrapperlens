import { useState } from "react";
import type { RequestReceipt, WrapperStatus } from "@/lib/types";

export function formatUsd(value: number | null, maximumFractionDigits = 2): string {
  if (value === null || !Number.isFinite(value)) return "Not available";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits,
    minimumFractionDigits: maximumFractionDigits > 2 ? 2 : maximumFractionDigits,
  }).format(value);
}

export function formatCompactUsd(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "Not available";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: "compact",
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatBps(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "Not available";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(1)} bps`;
}

export function shortAddress(value: string | null): string {
  if (!value) return "Not available";
  return value.length <= 14 ? value : `${value.slice(0, 6)}…${value.slice(-6)}`;
}

export function statusTone(status: WrapperStatus): string {
  if (status === "ELIGIBLE") return "good";
  if (status === "POSSIBLE_UNIT_MISMATCH" || status === "PRICE_OUTLIER" || status === "API_ERROR") return "bad";
  if (status === "BELOW_THRESHOLD" || status === "MISSING_PRICE" || status === "MISSING_LIQUIDITY") return "warn";
  return "muted";
}

function receiptLabel(receipt: RequestReceipt): string {
  if (receipt.purpose === "pool_history") return "Hourly pool candles";
  if (receipt.purpose === "rwa_detail") return "RWA wrapper detail";
  if (receipt.purpose === "rwa_list") return "RWA list";
  if (receipt.purpose === "solana_pools") return "Solana top pools";
  return "RWA tickers";
}

export function ReceiptCard({ receipt }: { receipt: RequestReceipt }) {
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "manual">("idle");
  const copyCurl = async () => {
    try {
      await navigator.clipboard.writeText(receipt.curl);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("manual");
    }
  };

  return (
    <div className="receipt-card">
      <div className="receipt-head">
        <div>
          <strong>{receiptLabel(receipt)}</strong>
          <code>{receipt.endpointPath}</code>
        </div>
        <span className={receipt.error ? "pill bad" : "pill good"}>{receipt.httpStatus ? `HTTP ${receipt.httpStatus}` : "No response"}</span>
      </div>
      <dl className="receipt-meta">
        <div><dt>Timestamp</dt><dd>{new Date(receipt.requestTimestamp).toLocaleString()}</dd></div>
        <div><dt>Duration</dt><dd>{receipt.durationMs} ms</dd></div>
        <div><dt>Query</dt><dd><code>{receipt.query ? JSON.stringify(receipt.query) : "{}"}</code></dd></div>
      </dl>
      {receipt.error ? <p className="error-text">{receipt.error}</p> : null}
      <div className="curl-row">
        <code>{receipt.curl}</code>
        <button type="button" onClick={copyCurl} aria-live="polite">{copyStatus === "copied" ? "Copied" : "Copy curl"}</button>
      </div>
      {copyStatus === "manual" && <p role="status">Clipboard unavailable. Select the command above to copy it manually.</p>}
      <details>
        <summary>Raw response object</summary>
        <pre>{JSON.stringify(receipt.raw ?? null, null, 2)}</pre>
      </details>
    </div>
  );
}

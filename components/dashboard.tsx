"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { AnalysisResponse, RequestReceipt, RwaListItem, WrapperAnalysis, WrapperStatus } from "@/lib/types";
import { DEFAULT_RWA_ID } from "@/lib/config";

function formatUsd(value: number | null, maximumFractionDigits = 2): string {
  if (value === null || !Number.isFinite(value)) return "Not available";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits,
    minimumFractionDigits: maximumFractionDigits > 2 ? 2 : maximumFractionDigits,
  }).format(value);
}

function formatCompactUsd(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "Not available";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: "compact",
    maximumFractionDigits: 2,
  }).format(value);
}

function formatBps(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "Not available";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(1)} bps`;
}

function shortAddress(value: string | null): string {
  if (!value) return "Not available";
  return value.length <= 14 ? value : `${value.slice(0, 6)}…${value.slice(-6)}`;
}

function statusTone(status: WrapperStatus): string {
  if (status === "ELIGIBLE") return "good";
  if (status === "POSSIBLE_UNIT_MISMATCH" || status === "PRICE_OUTLIER" || status === "API_ERROR") return "bad";
  if (status === "BELOW_THRESHOLD" || status === "MISSING_PRICE" || status === "MISSING_LIQUIDITY") return "warn";
  return "muted";
}

function verdictTone(verdict: AnalysisResponse["verdict"] | undefined): string {
  if (verdict === "COMPARABLE_SPREAD") return "good";
  if (verdict === "NO_CLEAR_SPREAD") return "neutral";
  if (verdict === "REVIEW_REQUIRED") return "bad";
  return "warn";
}

function receiptLabel(receipt: RequestReceipt): string {
  if (receipt.purpose === "rwa_detail") return "RWA wrapper detail";
  if (receipt.purpose === "rwa_list") return "RWA list";
  if (receipt.purpose === "solana_pools") return "Solana top pools";
  return "RWA tickers";
}

function ReceiptCard({ receipt }: { receipt: RequestReceipt }) {
  const copyCurl = async () => {
    try {
      await navigator.clipboard.writeText(receipt.curl);
    } catch {
      // Clipboard access can be unavailable in insecure contexts; the curl remains visible for manual copy.
    }
  };

  return (
    <div className="receipt-card">
      <div className="receipt-head">
        <div>
          <strong>{receiptLabel(receipt)}</strong>
          <code>{receipt.endpointPath}</code>
        </div>
        <span className={receipt.error ? "pill bad" : "pill good"}>HTTP {receipt.httpStatus ?? "no response"}</span>
      </div>
      <dl className="receipt-meta">
        <div><dt>Timestamp</dt><dd>{new Date(receipt.requestTimestamp).toLocaleString()}</dd></div>
        <div><dt>Duration</dt><dd>{receipt.durationMs} ms</dd></div>
        <div><dt>Query</dt><dd><code>{receipt.query ? JSON.stringify(receipt.query) : "{}"}</code></dd></div>
      </dl>
      {receipt.error ? <p className="error-text">{receipt.error}</p> : null}
      <div className="curl-row">
        <code>{receipt.curl}</code>
        <button type="button" onClick={copyCurl}>Copy curl</button>
      </div>
      <details>
        <summary>Raw response object</summary>
        <pre>{JSON.stringify(receipt.raw ?? null, null, 2)}</pre>
      </details>
    </div>
  );
}

function EvidenceDrawer({ wrapper, analysis, onClose }: { wrapper: WrapperAnalysis; analysis: AnalysisResponse; onClose: () => void }) {
  const detailReceipts = analysis.receipts.filter((receipt) => receipt.purpose === "rwa_detail");
  const receipts = [...wrapper.receipts, ...detailReceipts];

  return (
    <div className="drawer-backdrop" role="presentation" onClick={onClose}>
      <aside className="drawer" aria-label={`Evidence for ${wrapper.name}`} onClick={(event) => event.stopPropagation()}>
        <button type="button" className="drawer-close" onClick={onClose}>Close</button>
        <p className="eyebrow">Evidence receipt</p>
        <h2>{wrapper.name}</h2>
        <p className="drawer-subtitle">{analysis.rwa.name} · {wrapper.symbol} · status {wrapper.status}</p>

        <section className="drawer-section">
          <h3>Identity and Solana records</h3>
          <dl className="fact-grid">
            <div><dt>Underlying</dt><dd>{analysis.rwa.name} ({analysis.rwa.symbol})</dd></div>
            <div><dt>CoinGecko coin ID</dt><dd>{wrapper.coinId ?? "Not available"}</dd></div>
            <div><dt>Issuer</dt><dd>{wrapper.issuerName ?? "Not available"}</dd></div>
            <div>
              <dt>Solana mint</dt>
              <dd>{wrapper.solscanUrl ? <a href={wrapper.solscanUrl} target="_blank" rel="noreferrer">{wrapper.solanaMint}</a> : "Not available"}</dd>
            </div>
            <div>
              <dt>Primary pool</dt>
              <dd>{wrapper.primaryPoolSolscanUrl ? <a href={wrapper.primaryPoolSolscanUrl} target="_blank" rel="noreferrer">{wrapper.primaryPoolAddress}</a> : "Not available"}</dd>
            </div>
            <div><dt>DEX</dt><dd>{wrapper.primaryDex ?? "Not available"}</dd></div>
          </dl>
        </section>

        <section className="drawer-section">
          <h3>Source values used</h3>
          <dl className="fact-grid">
            <div><dt>Observed pool price</dt><dd>{formatUsd(wrapper.observedPriceUsd, 6)}</dd></div>
            <div><dt>Primary pool reserve</dt><dd>{formatUsd(wrapper.reserveUsd)}</dd></div>
            <div><dt>Primary pool 24h volume</dt><dd>{formatUsd(wrapper.volume24hUsd)}</dd></div>
            <div><dt>Deviation from reference</dt><dd>{formatBps(wrapper.deviationBps)}</dd></div>
            <div><dt>Pools examined</dt><dd>{wrapper.poolsExamined}</dd></div>
          </dl>
        </section>

        <section className="drawer-section">
          <h3>Reference-price calculation</h3>
          <dl className="fact-grid">
            <div><dt>Preliminary median</dt><dd>{formatUsd(wrapper.calculation.preliminaryMedianPriceUsd, 6)}</dd></div>
            <div><dt>Final reference</dt><dd>{formatUsd(wrapper.calculation.finalReferencePriceUsd, 6)}</dd></div>
            <div><dt>Included in reference</dt><dd>{wrapper.calculation.includedInReference ? "Yes" : "No"}</dd></div>
            <div><dt>Distance from preliminary median</dt><dd>{wrapper.calculation.distanceFromPreliminaryMedianPct === null ? "Not available" : `${wrapper.calculation.distanceFromPreliminaryMedianPct.toFixed(2)}%`}</dd></div>
            <div><dt>Matched ratio</dt><dd>{wrapper.calculation.matchedRatio === null ? "None detected" : `${wrapper.calculation.matchedRatio}x`}</dd></div>
          </dl>
          {wrapper.exclusionReasons.length > 0 ? (
            <div className="reason-box">
              <strong>Exclusion reasons</strong>
              <ul>{wrapper.exclusionReasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
            </div>
          ) : <p className="muted-text">No exclusion reasons. This wrapper passed the displayed eligibility and comparison rules.</p>}
        </section>

        <section className="drawer-section">
          <h3>Request receipts</h3>
          {receipts.map((receipt) => <ReceiptCard key={`${receipt.id}-${receipt.requestTimestamp}`} receipt={receipt} />)}
        </section>
      </aside>
    </div>
  );
}

function MethodologyPanel({ onClose }: { onClose: () => void }) {
  return (
    <div className="drawer-backdrop" role="presentation" onClick={onClose}>
      <aside className="drawer methodology" onClick={(event) => event.stopPropagation()}>
        <button type="button" className="drawer-close" onClick={onClose}>Close</button>
        <p className="eyebrow">Methodology</p>
        <h2>Deterministic comparison rules</h2>
        <ol className="method-list">
          <li><strong>Pool selection.</strong> WrapperLens uses each wrapper's exact Solana mint, examines the returned ranked top pools, considers only pools with a finite positive token price, and selects the pool with the highest valid reserve.</li>
          <li><strong>Eligibility thresholds.</strong> A wrapper must have a Solana mint, at least one returned pool, valid price, reserve and volume, at least $50,000 primary-pool reserve, and at least $10,000 primary-pool 24-hour volume. These are product thresholds, not universal liquidity or safety claims.</li>
          <li><strong>Reference price.</strong> The preliminary median is calculated across eligible wrappers. Rows approximately 5% or more away are outliers. Rows close to recognizable ratios such as 31.1035x, 32.1507x, or simple share ratios are flagged as possible unit mismatches. Both are excluded from the final median reference.</li>
          <li><strong>Spread formula.</strong> deviationBps = ((wrapperPrice − referencePrice) / referencePrice) × 10,000. Displayed spread is the high-low difference across included wrappers in basis points of the reference.</li>
          <li><strong>Unit mismatch limitation.</strong> Ratio detection is only a warning. WrapperLens never normalizes or rewrites the source price.</li>
          <li><strong>Coverage limitation.</strong> CoinGecko returns ranked top pools, not guaranteed complete pool coverage. Reserve is the selected pool's reserve, not total Solana liquidity.</li>
          <li><strong>Interpretation.</strong> Results are market observations, not financial advice, execution instructions, or arbitrage guarantees.</li>
        </ol>
      </aside>
    </div>
  );
}

export default function Dashboard() {
  const [rwaOptions, setRwaOptions] = useState<RwaListItem[]>([]);
  const [rwaId, setRwaId] = useState(DEFAULT_RWA_ID);
  const [analysis, setAnalysis] = useState<AnalysisResponse | null>(null);
  const [selected, setSelected] = useState<WrapperAnalysis | null>(null);
  const [methodologyOpen, setMethodologyOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastSuccess, setLastSuccess] = useState<string | null>(null);

  const loadAnalysis = useCallback(async (id: string) => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/analysis?rwaId=${encodeURIComponent(id)}`, { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.detail ? `${body.error}: ${body.detail}` : body.error ?? "Analysis request failed");
      setAnalysis(body as AnalysisResponse);
      setLastSuccess(new Date().toISOString());
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Analysis request failed");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    async function loadOptions() {
      try {
        const response = await fetch("/api/rwas", { cache: "no-store" });
        const body = await response.json();
        if (response.ok && Array.isArray(body.data) && body.data.length > 0) {
          setRwaOptions(body.data);
          if (!body.data.some((item: RwaListItem) => item.id === rwaId)) setRwaId(body.data[0].id);
        }
      } catch {
        // Analysis remains useful even when the selector metadata request fails.
      }
    }
    loadOptions();
    loadAnalysis(DEFAULT_RWA_ID);
    // Initial load only; subsequent refreshes are explicit user actions or selector changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadAnalysis]);

  const selectRwa = (nextId: string) => {
    setRwaId(nextId);
    setSelected(null);
    loadAnalysis(nextId);
  };

  const summary = useMemo(() => {
    if (!analysis) return null;
    return [
      { label: "Solana wrappers found", value: String(analysis.solanaWrappersFound) },
      { label: "Eligible for comparison", value: String(analysis.wrappersEligibleForComparison) },
      { label: "Reference price", value: formatUsd(analysis.referencePriceUsd, 6) },
      { label: "Observed spread", value: analysis.spreadBps === null ? "Not available" : `${analysis.spreadBps.toFixed(1)} bps` },
    ];
  }, [analysis]);

  return (
    <main className="page-shell">
      <header className="hero">
        <div>
          <p className="eyebrow">Analytics using CoinGecko and Solana onchain pool data</p>
          <h1>WrapperLens</h1>
          <p className="tagline">Compare tokenized real-world-asset wrappers using Solana market data, with evidence behind every number.</p>
        </div>
        <div className="attribution">
          <a href="https://www.coingecko.com/" target="_blank" rel="noreferrer">Price data by CoinGecko</a>
          <span>·</span>
          <a href="https://www.geckoterminal.com/" target="_blank" rel="noreferrer">On-chain data provided by GeckoTerminal</a>
        </div>
      </header>

      <section className="controls-panel" aria-label="Dashboard controls">
        <label>
          Real-world asset
          <select value={rwaId} onChange={(event) => selectRwa(event.target.value)} disabled={loading}>
            {(rwaOptions.length > 0 ? rwaOptions : [{ id: DEFAULT_RWA_ID, symbol: "XAU", name: "Gold", asset_type: "commodity" }]).map((item) => (
              <option key={item.id} value={item.id}>{item.name} ({item.symbol.toUpperCase()})</option>
            ))}
          </select>
        </label>
        <button type="button" className="primary-button" onClick={() => loadAnalysis(rwaId)} disabled={loading}>{loading ? "Refreshing…" : "Refresh live data"}</button>
        <button type="button" className="secondary-button" onClick={() => setMethodologyOpen(true)}>Methodology</button>
        <div className="last-success">Last successful request: {lastSuccess ? new Date(lastSuccess).toLocaleTimeString() : "None yet"}</div>
      </section>

      {error ? (
        <section className="state-card error-state">
          <strong>Live data request failed</strong>
          <p>{error}</p>
          <p>No market numbers are being substituted. Fix the API issue or retry.</p>
        </section>
      ) : null}

      {loading && !analysis ? (
        <section className="state-card">Loading live CoinGecko RWA and Solana pool data…</section>
      ) : null}

      {analysis ? (
        <>
          {analysis.partial ? <section className="state-card warn-state">Partial result: at least one wrapper request failed. Successful rows are preserved and failed rows remain visible.</section> : null}
          {analysis.receipts.some((receipt) => receipt.httpStatus === 429) ? <section className="state-card warn-state">CoinGecko rate limiting affected at least one wrapper request. Rows depending on that request are marked API_ERROR; no market data was substituted.</section> : null}
          {analysis.wrappers.length === 0 ? <section className="state-card">CoinGecko returned no wrapper tokens for this RWA. No comparison is being inferred.</section> : null}

          <section className="summary-grid" aria-label="Analysis summary">
            {summary?.map((card) => (
              <div className="summary-card" key={card.label}>
                <span>{card.label}</span>
                <strong>{card.value}</strong>
              </div>
            ))}
            <div className={`summary-card verdict ${verdictTone(analysis.verdict)}`}>
              <span>Deterministic verdict</span>
              <strong>{analysis.verdict}</strong>
              <p>{analysis.verdictExplanation}</p>
            </div>
          </section>

          <section className="table-card">
            <div className="table-head">
              <div>
                <h2>{analysis.rwa.name} wrappers</h2>
                <p>Observed values come from the selected primary Solana pool for each exact mint.</p>
              </div>
              <span className="coverage-note">Ranked top pools only; not complete pool coverage.</span>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Wrapper</th>
                    <th>Issuer</th>
                    <th>Solana mint</th>
                    <th>Primary Solana pool</th>
                    <th>Observed pool price</th>
                    <th>Primary pool reserve</th>
                    <th>Primary pool 24h volume</th>
                    <th>Deviation from reference</th>
                    <th>Status</th>
                    <th>Evidence</th>
                  </tr>
                </thead>
                <tbody>
                  {analysis.wrappers.map((wrapper) => (
                    <tr
                      key={`${wrapper.coinId ?? wrapper.symbol}-${wrapper.solanaMint ?? "no-mint"}`}
                      className={wrapper.status === "ELIGIBLE" ? "selectable-row" : "excluded-row selectable-row"}
                      onClick={() => setSelected(wrapper)}
                      tabIndex={0}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") setSelected(wrapper);
                      }}
                    >
                      <td>
                        <strong>{wrapper.symbol}</strong>
                        <small>{wrapper.name}</small>
                      </td>
                      <td>{wrapper.issuerName ?? "Not available"}</td>
                      <td>{wrapper.solscanUrl ? <a href={wrapper.solscanUrl} target="_blank" rel="noreferrer">{shortAddress(wrapper.solanaMint)}</a> : "Not available"}</td>
                      <td>
                        {wrapper.primaryPoolSolscanUrl ? <a href={wrapper.primaryPoolSolscanUrl} target="_blank" rel="noreferrer">{wrapper.primaryPoolName ?? shortAddress(wrapper.primaryPoolAddress)}</a> : "Not available"}
                        {wrapper.primaryDex ? <small>{wrapper.primaryDex}</small> : null}
                      </td>
                      <td>{formatUsd(wrapper.observedPriceUsd, 6)}</td>
                      <td>{formatCompactUsd(wrapper.reserveUsd)}</td>
                      <td>{formatCompactUsd(wrapper.volume24hUsd)}</td>
                      <td>{formatBps(wrapper.deviationBps)}</td>
                      <td><span className={`pill ${statusTone(wrapper.status)}`}>{wrapper.status}</span></td>
                      <td><button type="button" className="evidence-button" onClick={() => setSelected(wrapper)}>Open receipt</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="limitations">
            <h2>Known limitations</h2>
            <ul>{analysis.limitations.map((item) => <li key={item}>{item}</li>)}</ul>
          </section>

          {selected ? <EvidenceDrawer wrapper={selected} analysis={analysis} onClose={() => setSelected(null)} /> : null}
        </>
      ) : null}

      {methodologyOpen ? <MethodologyPanel onClose={() => setMethodologyOpen(false)} /> : null}
    </main>
  );
}

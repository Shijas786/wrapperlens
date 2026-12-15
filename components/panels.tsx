import { DEFAULT_THRESHOLDS } from "@/lib/analysis";
import type { AnalysisResponse, Thresholds, WrapperAnalysis } from "@/lib/types";
import { formatBps, formatUsd, statusTone, ReceiptCard } from "./receipts";
import { useEffect, useRef, type ReactNode } from "react";

function Drawer({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  function dismiss() {
    ref.current?.close();
    onClose();
  }

  return (
    <dialog ref={ref} aria-label={title} className="drawer" onCancel={dismiss}
      onClick={event => { if (event.target === event.currentTarget) dismiss(); }}>
      <div className="drawer-body">
        <div className="drawer-bar">
          <span className="eyebrow">{title}</span>
          <button type="button" className="drawer-close" onClick={dismiss}>Close <span aria-hidden="true">×</span></button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function EvidenceDrawer({ wrapper, analysis, onClose }: { wrapper: WrapperAnalysis; analysis: AnalysisResponse; onClose: () => void }) {
  const detailReceipts = analysis.receipts.filter((receipt) => receipt.purpose === "rwa_detail");
  const receipts = [...wrapper.receipts, ...detailReceipts];

  return (
    <Drawer title="Evidence receipt" onClose={onClose}>
      <h2>{wrapper.name}</h2>
      <p className="drawer-subtitle">{analysis.rwa.name} · {wrapper.symbol} · <span className={`pill ${statusTone(wrapper.status)}`}>{wrapper.status.replaceAll("_", " ")}</span></p>

      {wrapper.exclusionReasons.length > 0 && <div className="reason-box">{wrapper.exclusionReasons.join(" ")}</div>}
      <section className="drawer-section">
        <h3>Identity and Solana records</h3>
        <dl className="fact-grid">
          <div><dt>Underlying</dt><dd>{analysis.rwa.name} ({analysis.rwa.symbol})</dd></div>
          <div><dt>CoinGecko coin ID</dt><dd>{wrapper.coinId ?? "Not available"}</dd></div>
          <div><dt>Issuer</dt><dd>{wrapper.issuerName ?? wrapper.issuerId ?? "Not available"}</dd></div>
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
          <div><dt>Observed pool price</dt><dd>{formatUsd(wrapper.observedPriceUsd, 16)}</dd></div>
          <div><dt>Primary pool reserve</dt><dd>{formatUsd(wrapper.reserveUsd, 16)}</dd></div>
          <div><dt>Primary pool 24h volume</dt><dd>{formatUsd(wrapper.volume24hUsd, 16)}</dd></div>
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
          <div><dt>Matched ratio</dt><dd>{wrapper.calculation.preliminaryMedianPriceUsd === null ? "Not evaluated" : wrapper.calculation.matchedRatio === null ? "None detected" : `${wrapper.calculation.matchedRatio}x`}</dd></div>
        </dl>
      </section>

      <section className="drawer-section">
        <h3>Request receipts</h3>
        {receipts.map((receipt) => <ReceiptCard key={`${receipt.id}-${receipt.requestTimestamp}`} receipt={receipt} />)}
      </section>
    </Drawer>
  );
}

export function MethodologyPanel({ thresholds = DEFAULT_THRESHOLDS, onClose }: { thresholds?: Thresholds; onClose: () => void }) {
  return (
    <Drawer title="Methodology" onClose={onClose}>
      <h2>How we compare wrappers</h2>
      <ol className="method-list">
        <li><strong>Choose one pool per mint.</strong> For each distinct Solana mint, take the highest-reserve pool with a positive price and reserve from CoinGecko’s ranked results. This is not total Solana liquidity.</li>
        <li><strong>Check liquidity.</strong> Require at least {formatUsd(thresholds.minReserveUsd, 0)} in primary pool reserve and {formatUsd(thresholds.minVolume24hUsd, 0)} in 24h volume. These are comparison rules, not safety ratings.</li>
        <li><strong>Check units.</strong> Exclude prices at least {thresholds.outlierReviewFraction * 100}% away from the preliminary median. Flag possible unit differences such as a 31.1035× ounce-to-gram ratio or a share multiple. Never rewrite the observed price.</li>
        <li><strong>Calculate the reference.</strong> Take the unweighted median of the remaining prices. A wrapper’s deviation is (price − reference) ÷ reference × 10,000. One basis point (bp) is 0.01%.</li>
        <li><strong>Measure the gap.</strong> Spread = (highest − lowest) ÷ reference × 10,000. A gap of at least {thresholds.minDisplayedSpreadBps} bps meets the display threshold. This compares pool observations, not executable quotes or underlying spot prices.</li>
        <li><strong>Read the verdict.</strong> Fewer than two qualifying mints means insufficient data. Otherwise, request failures, unit flags or outliers require review, even if the gap meets the threshold.</li>
      </ol>
    </Drawer>
  );
}

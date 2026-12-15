import { useState } from "react";
import { spreadText, summarize, statuses, verdicts } from "@/lib/insights";
import type { AnalysisResponse, WrapperAnalysis } from "@/lib/types";
import { Share } from "./share";
import { History } from "./history";
import { EvidenceDrawer } from "./panels";
import { formatBps, formatCompactUsd, formatUsd, shortAddress, statusTone } from "./receipts";

function PriceRange({ rows, reference, open }: {
  rows: WrapperAnalysis[]; reference: number; open: (row: WrapperAnalysis) => void;
}) {
  const ordered = rows;
  const low = ordered[0].observedPriceUsd!;
  const high = ordered[ordered.length - 1].observedPriceUsd!;
  if (low === high) {
    return <div className="range"><span className="eyebrow">Identical prices</span><p>All included wrappers have the same observed price.</p></div>;
  }
  const position = (value: number) => `${100 * (value - low) / (high - low)}%`;
  return (
    <div className="range">
      <div className="range-title"><span>Eligible price range</span><span>│ Median</span></div>
      <div className="track" aria-hidden="true">
        <i className="median" style={{ left: position(reference) }} />
        {ordered.map((row, index) => <i key={index} className="dot" style={{ left: position(row.observedPriceUsd!) }} />)}
      </div>
      <div className="range-labels">
        {[ordered[0], ordered[ordered.length - 1]].map((row, index) => (
          <button type="button" key={index} onClick={() => open(row)} aria-label={`Open ${row.name} receipt`}>
            <span>{index ? "High" : "Low"} · {row.symbol}{ordered[0].symbol === ordered[ordered.length - 1].symbol ? ` (${row.issuerName ?? row.name})` : ""}</span>
            <strong>{formatUsd(row.observedPriceUsd, 4)} ↗</strong>
          </button>
        ))}
      </div>
    </div>
  );
}

function WrapperRow({ row, open }: { row: WrapperAnalysis; open: () => void }) {
  return (
    <tr onClick={event => {
      if (!(event.target as Element).closest("a,button")) {
        event.currentTarget.querySelector("button")?.focus({ preventScroll: true });
        open();
      }
    }}>
      <td className="identity">
        <strong title={row.name}>{row.symbol}</strong>
        <small>{row.issuerName ?? row.name}</small>
      </td>
      <td className="venue">
        {row.primaryPoolSolscanUrl ? <a href={row.primaryPoolSolscanUrl} target="_blank" rel="noreferrer">{row.primaryPoolName ?? shortAddress(row.primaryPoolAddress)} ↗</a> : <span>—</span>}
        {row.primaryDex && <small>{row.primaryDex}</small>}
        {row.solscanUrl && <small><a href={row.solscanUrl} target="_blank" rel="noreferrer" aria-label={`Solscan mint for ${row.name}`}>{shortAddress(row.solanaMint)} ↗</a></small>}
      </td>
      <td className="number price" data-label="Pool price">{row.observedPriceUsd === null ? "—" : formatUsd(row.observedPriceUsd, 4)}</td>
      <td className="number delta" data-label="Deviation">{row.deviationBps === null ? "—" : formatBps(row.deviationBps)}</td>
      <td className="number reserve" data-label="Pool reserve">{row.reserveUsd === null ? "—" : formatCompactUsd(row.reserveUsd)}</td>
      <td className="number volume" data-label="24h volume">{row.volume24hUsd === null ? "—" : formatCompactUsd(row.volume24hUsd)}</td>
      <td className="status">
        <span className={`pill ${statusTone(row.status)}`} title={row.exclusionReasons.join(" ")}>{statuses[row.status]}</span>
      </td>
      <td className="evidence">
        <button type="button" onClick={open} aria-label={`Open receipt for ${row.name}`} aria-haspopup="dialog">
          Receipt <span aria-hidden="true">›</span>
        </button>
      </td>
    </tr>
  );
}

export function Comparison({ analysis, loadHistory }: { analysis: AnalysisResponse; loadHistory: () => void }) {
  const [selected, setSelected] = useState<WrapperAnalysis | null>(null);
  const [filter, setFilter] = useState<"All" | "Eligible" | "Excluded">("All");
  const { wrappers, verdict, referencePriceUsd, thresholds, solanaWrappersFound } = analysis;
  const summary = summarize(analysis);
  const eligible = wrappers.filter(row => row.calculation.includedInReference);
  const excluded = wrappers.filter(row => !row.calculation.includedInReference)
    .sort((a, b) => Number(!!b.solanaMint) - Number(!!a.solanaMint));
  const groups = { All: [...eligible, ...excluded], Eligible: eligible, Excluded: excluded };
  const visible = groups[filter];
  const [label, tone] = verdicts[verdict];
  const limited = analysis.receipts.some(receipt => receipt.httpStatus === 429);

  return (
    <>
      {analysis.partial && <p className="notice" role="status">{limited ? "CoinGecko rate limit reached." : "Partial results."} Failed pool requests are excluded. Refresh to retry.</p>}

      <section className="panel summary" aria-label="Analysis summary" aria-live="polite">
        <div className="verdict">
          <div className={`eyebrow ${tone}`}><i />{label}</div>
          <h2>{spreadText(analysis)}</h2>
          <p>{summary.insight}</p>
        </div>
        {eligible.length >= 2 && referencePriceUsd !== null
          ? <PriceRange rows={summary.sorted} reference={referencePriceUsd} open={setSelected} />
          : <div className="range"><span className="eyebrow">Eligibility checks</span><p>Each primary pool needs {formatUsd(thresholds.minReserveUsd, 0)} in reserve and {formatUsd(thresholds.minVolume24hUsd, 0)} in 24h volume. Check the receipts for exclusions.</p></div>}
        <dl className="metrics">
          <div><dt>Median reference</dt><dd>{referencePriceUsd === null ? "—" : formatUsd(referencePriceUsd, 4)}</dd></div>
          <div className="coverage"><dt>Comparison coverage</dt><dd>{summary.coverage}</dd>
            {solanaWrappersFound > 0 && <meter aria-label="Eligible Solana mints" value={eligible.length} max={solanaWrappersFound} />}
            {summary.breakdown && <small>{summary.breakdown}</small>}
          </div>
          <div><dt>Updated (UTC)</dt><dd><time dateTime={analysis.generatedAt} title={analysis.generatedAt}>{new Date(analysis.generatedAt).toISOString().slice(11, 19)}</time></dd></div>
        </dl>
        <Share key={summary.rules} analysis={analysis} summary={summary} />
      </section>

      <History analysis={analysis} rows={summary.sorted} load={loadHistory} />

      <section className="panel table-card">
        <div className="table-head">
          <h2>{analysis.rwa.name} wrappers</h2>
          <div className="filters" role="group" aria-label="Filter wrappers">
            {(["All", "Eligible", "Excluded"] as const).map(name =>
              <button type="button" key={name} aria-pressed={filter === name} onClick={() => setFilter(name)}>{name} <span>{groups[name].length}</span></button>)}
          </div>
        </div>
        {visible.length > 0 ? (
          <table aria-label="Wrapper comparison">
            <thead>
              <tr>
                <th>Wrapper / issuer</th><th>Primary pool / mint</th>
                <th className="number">Pool price</th><th className="number">Deviation</th>
                <th className="number">Pool reserve</th><th className="number">24h volume</th>
                <th>Status</th><th>Evidence</th>
              </tr>
            </thead>
            <tbody>
              {visible.map(row => <WrapperRow key={wrappers.indexOf(row)} row={row} open={() => setSelected(row)} />)}
            </tbody>
          </table>
        ) : <p className="empty">{wrappers.length ? `No ${filter.toLowerCase()} wrappers for this asset.` : "CoinGecko returned no wrappers for this asset."}</p>}
        <p className="table-note">Ranked Solana pools only. Reserve and volume refer to one primary pool per mint. Select a row for evidence.</p>
      </section>

      <details className="limitations">
        <summary>Coverage and limitations</summary>
        <ul>{analysis.limitations.map(item => <li key={item}>{item}</li>)}</ul>
      </details>
      {selected && <EvidenceDrawer wrapper={selected} analysis={analysis} onClose={() => setSelected(null)} />}
    </>
  );
}

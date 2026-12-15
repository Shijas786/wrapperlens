import { useState } from "react";
import { hourlySpreads } from "@/lib/history";
import type { AnalysisResponse, WrapperAnalysis } from "@/lib/types";

function hour(time: number) {
  return new Date(time * 1000).toISOString().slice(5, 16).replace("T", " ");
}

export function History({ analysis, rows, load }: {
  analysis: AnalysisResponse; rows: WrapperAnalysis[]; load: () => void;
}) {
  const [index, setIndex] = useState<number | null>(null);
  const points = hourlySpreads(analysis);
  const valid = points.filter(p => p.bps !== null);
  const max = Math.max(...valid.map(p => p.bps!), 0.1);
  const selected = index === null ? valid.at(-1) : points[index];
  const missing = rows.filter(row => !analysis.hourlyCloses?.[row.solanaMint!]);
  return (
    <section className="panel history" aria-label="Historical spread">
      <div className="history-head">
        <h2>Spread history <small>24h · UTC</small></h2>
        {rows.length >= 2 && <button type="button" onClick={load}>{analysis.hourlyCloses ? "Refresh history" : "Load history & refresh"}</button>}
      </div>
      {rows.length < 2 ? <p>Two eligible mints are needed for a historical comparison.</p>
        : !analysis.hourlyCloses ? <p>Refresh this asset and compare hourly closes for its eligible Solana pools.</p>
        : missing.length ? <p role="status">History unavailable for {missing.map(row => row.symbol).join(", ")}. Check the receipts or retry. The current verdict is unaffected.</p>
        : !valid.length ? <p>No matching hourly trades across all eligible pools in the last 24 completed hours.</p>
        : <>
          <div className="chart-meta" aria-live="polite">
            <span>{valid.length}/24 matched hours · Peak {Math.max(...valid.map(p => p.bps!)).toFixed(2)} bps</span>
            {selected && <strong>{hour(selected.time)} UTC · {selected.bps === null ? "No match" : `${selected.bps.toFixed(2)} bps`}</strong>}
          </div>
          <div className="bars" role="group" aria-label="Hourly high–low gaps, in basis points">
            {points.map(({ time, bps }, i) => (
              <button key={time} type="button" aria-pressed={time === selected?.time}
                aria-label={`${hour(time)} UTC: ${bps === null ? "missing" : `${bps.toFixed(2)} bps`}`}
                onFocus={() => setIndex(i)} onClick={() => setIndex(i)} onPointerEnter={() => setIndex(i)}>
                {bps === null ? <span>·</span> : <i style={{ height: `${100 * bps / max}%` }} />}
              </button>
            ))}
          </div>
          <div className="chart-meta"><span>{hour(points[0].time)}</span><span>{hour(points[23].time)}</span></div>
          <p>Hourly USD closes of today’s eligible pools, relative to each hour’s median. Dots mark missing hours. This is not a historical eligibility test. Open a receipt for source candles.</p>
        </>}
    </section>
  );
}

"use client";

import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { DEFAULT_THRESHOLDS, simulate } from "@/lib/analysis";
import { customRules, spreadText, verdicts } from "@/lib/insights";
import { DEFAULT_RWA_ID } from "@/lib/config";
import type { AnalysisResponse, RwaListItem } from "@/lib/types";
import { MethodologyPanel } from "./panels";
import { Comparison } from "./comparison";

const gold: RwaListItem = { id: DEFAULT_RWA_ID, symbol: "XAU", name: "Gold", asset_type: "commodity" };

async function request<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(path, { cache: "no-store", signal });
  if (response.status === 429) throw new Error("CoinGecko’s rate limit was reached. Wait a moment before refreshing.");
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) throw new Error(body?.detail || body?.error || "The data service did not return a result. Try refreshing.");
  return body;
}

type Results = Record<string, { data?: AnalysisResponse; error?: string }>;

function AssetLoader({ id, history, save }: { id: string; history: boolean; save: Dispatch<SetStateAction<Results>> }) {
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    request<AnalysisResponse>(`/api/analysis?rwaId=${encodeURIComponent(id)}${history ? "&history=1" : ""}`, signal)
      .then(data => {
        if (data.rwa.id !== id) throw new Error("The returned asset did not match the selection.");
        if (!signal.aborted) save(previous => ({ ...previous, [id]: { data } }));
      })
      .catch(error => {
        if (!signal.aborted) save(previous => ({ ...previous, [id]: { error: error instanceof Error ? error.message : "Analysis unavailable." } }));
      });
    return () => controller.abort();
  }, [id, history, save]);
  return null;
}

export default function Dashboard() {
  const [options, setOptions] = useState<RwaListItem[] | null>(null);
  const [choice, setChoice] = useState(DEFAULT_RWA_ID);
  const [retryList, setRetryList] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [results, setResults] = useState<Results>({});
  const [overview, setOverview] = useState(false);
  const [historyId, setHistoryId] = useState("");
  const [thresholds, setThresholds] = useState(DEFAULT_THRESHOLDS);
  const [methodologyOpen, setMethodologyOpen] = useState(false);
  const assets = options?.length ? options : [gold];
  const asset = assets.find(item => item.id === choice) ?? assets[0];
  const id = asset.id;
  const current = results[id];
  const analysis = current?.data && simulate(current.data, thresholds);
  const loading = !current;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    request<{ data: RwaListItem[] }>("/api/rwas", signal)
      .then(({ data }) => { if (!signal.aborted) setOptions(Array.isArray(data) ? data : []); })
      .catch(() => { if (!signal.aborted) setOptions([]); });
    return () => controller.abort();
  }, [retryList]);

  function reload() {
    setHistoryId(historyId === id ? id : "");
    setResults({});
    setRefresh(value => value + 1);
    if (!options?.length) setRetryList(value => value + 1);
  }

  return (
    <>
      <header className="masthead">
        <div className="shell nav">
          <div className="brand">
            <svg width="34" height="34" viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
              <ellipse cx="14" cy="18" rx="10" ry="14" transform="rotate(32 14 18)" />
              <ellipse cx="22" cy="18" rx="10" ry="14" transform="rotate(32 22 18)" />
            </svg>
            WrapperLens
          </div>
          <span className="chain"><i aria-hidden="true" />Solana</span>
          <button type="button" className="method-button" onClick={() => setMethodologyOpen(true)}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
              <path d="M12 6C9 4 6 4 2 4v15c4 0 7 0 10 2 3-2 6-2 10-2V4c-4 0-7 0-10 2v15" />
            </svg>
            Methodology
          </button>
        </div>
      </header>

      <main className="shell">
        {(overview ? assets : [asset]).map(item => !results[item.id] &&
          <AssetLoader key={`${item.id}-${refresh}`} id={item.id} history={item.id === historyId} save={setResults} />)}
        <section className="toolbar" aria-label="Dashboard controls">
          <div>
            <h1>Same asset. Different wrappers.</h1>
            <p>Which prices are actually comparable? Check Solana pools, exclusions and sources.</p>
          </div>
          <div className="controls">
            <select aria-label="Real-world asset" value={id} onChange={event => {
              if (!overview) {
                setResults({});
                setHistoryId("");
              }
              setChoice(event.target.value);
            }}>
              {assets.map(item => <option key={item.id} value={item.id}>{item.name} ({item.symbol.toUpperCase()})</option>)}
            </select>
            <button type="button" className="refresh" disabled={loading} onClick={() => reload()} aria-label="Refresh live data">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" aria-hidden="true">
                <path d="M20 10A8.2 8.2 0 0 0 5 7L3 10m0-6v6h6m-5 4a8.2 8.2 0 0 0 15 3l2-3m0 6v-6h-6" />
              </svg>
              Refresh
            </button>
          </div>
        </section>

        <div className="settings">
          <button type="button" aria-expanded={overview} onClick={() => {
            if (overview) setResults(current ? { [id]: current } : {});
            setOverview(!overview);
          }}>
            {overview ? "Hide overview" : "Compare assets"}
          </button>
          <label>Min. reserve
            <select value={thresholds.minReserveUsd} onChange={e => setThresholds({ ...thresholds, minReserveUsd: Number(e.target.value) })}>
              {[10, 50, 100, 500].map(n => <option key={n} value={n * 1000}>${n}K</option>)}
            </select>
          </label>
          <label>Min. 24h volume
            <select value={thresholds.minVolume24hUsd} onChange={e => setThresholds({ ...thresholds, minVolume24hUsd: Number(e.target.value) })}>
              {[1, 10, 50].map(n => <option key={n} value={n * 1000}>${n}K</option>)}
            </select>
          </label>
          {customRules(thresholds) && <button type="button" className="reset" onClick={() => setThresholds(DEFAULT_THRESHOLDS)}>Custom · Reset</button>}
        </div>
        {overview && <section className="overview" aria-label="Asset overview">
          {assets.map(item => {
            const result = results[item.id];
            const data = result?.data && simulate(result.data, thresholds);
            return <button type="button" key={item.id} aria-pressed={item.id === id} onClick={() => setChoice(item.id)}>
              <strong>{item.name}</strong>
              {data ? <>
                <span className={verdicts[data.verdict][1]}>{spreadText(data)} · {verdicts[data.verdict][0]}</span>
                <small>{data.wrappersEligibleForComparison}/{data.solanaWrappersFound} eligible · {data.generatedAt.slice(11, 19)} UTC</small>
              </> : <span>{result?.error ? "Unavailable · Refresh to retry" : "Checking pools…"}</span>}
            </button>;
          })}
        </section>}
        {options?.length === 0 && !current?.error && <p className="notice" role="status">Asset list unavailable. Showing Gold only. Refresh to retry the list.</p>}
        {loading && <section className="panel state" role="status">Checking {asset.name} wrappers and Solana pools…</section>}
        {current?.error && (
          <section className="panel state" role="alert">
            <h2>Can’t load {asset.name} data</h2>
            <p>{current.error}</p>
            <button type="button" onClick={() => reload()}>Try again</button>
          </section>
        )}
        {analysis && <Comparison key={id} analysis={analysis} loadHistory={() => {
          setResults(previous => {
            const next = { ...previous };
            delete next[id];
            return next;
          });
          setHistoryId(id);
        }} />}
      </main>

      <footer className="shell">
        <a href="https://www.coingecko.com/" target="_blank" rel="noreferrer">Price data by CoinGecko ↗</a>
        <a href="https://www.geckoterminal.com/" target="_blank" rel="noreferrer">On-chain data provided by GeckoTerminal ↗</a>
      </footer>
      {methodologyOpen && <MethodologyPanel thresholds={analysis?.thresholds} onClose={() => setMethodologyOpen(false)} />}
    </>
  );
}

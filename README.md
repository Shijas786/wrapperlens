# WrapperLens

**Same asset. Different wrappers. Which prices are actually comparable?**

WrapperLens is an original hackathon web application for inspecting multiple tokenized wrappers of the same real-world asset. It groups wrappers by underlying asset, checks whether each wrapper has a Solana contract, observes ranked Solana pool data, calculates a deterministic reference price and spread, and keeps the source records available beside every displayed figure.

The product intentionally avoids trading instructions. It does not call any wrapper a best buy, safe asset, undervalued asset, or arbitrage opportunity.

## What it does

- **Problem:** the same tokenized real-world asset can exist in several wrappers whose observed prices and liquidity differ, while missing or inconsistent data can make a naive comparison misleading.
- **User:** RWA researchers, analysts, and hackathon judges who need a fast source-backed comparison rather than an unsupported trading recommendation.
- **Magic moment:** select an asset, inspect the wrapper spread, then open any row and reproduce the displayed price, reserve, volume, and deviation from the raw API receipt.
- **Concrete proof point:** every calculated row carries request-level evidence, and the recorded development discovery found six gold wrappers with Solana mints.

## Why it is novel

WrapperLens treats data integrity as part of the comparison mechanic. It does not merely show prices: it keeps excluded wrappers visible, separates primary-pool observations from aggregate market data, flags possible unit mismatches without correcting them, and returns `INSUFFICIENT_DATA` or `REVIEW_REQUIRED` when the evidence does not support a clean comparison.

![WrapperLens dashboard](public/screenshots/dashboard.png)

## Live demo

**Public app:** https://wrapperlens-production.up.railway.app

**Demo video:** [`public/demo/wrapperlens-demo.mp4`](public/demo/wrapperlens-demo.mp4) — 1 minute 56 seconds, including an AI-generated-voiceover disclosure.

The deployment is public and requires no wallet, login, or user account.

Thirty-second judge path:

1. Open the app.
2. Keep **Gold** selected or choose one of the ten verified assets, including NVIDIA, Apple, Tesla, Microsoft, Amazon, Broadcom, and metal/ETF groups.
3. Select **Compare assets** for a side-by-side snapshot. Each asset has its own UTC timestamp. Refresh updates the open overview.
4. Change the reserve or volume minimum. All open comparisons recalculate locally from the same observations. Reset restores the default rules.
5. Inspect the verdict, coverage and wrapper receipts. **Load history & refresh** requests a fresh snapshot with 24 completed hours of Solana pool candles.
6. **Copy insight** or **Download PNG** exports the current snapshot, including its UTC time, thresholds and attribution. Nothing is posted.


## Setup and local development

Requirements:

- Node.js 22.12+ on the 22.x line, 24.x, or 26+ (matching Vitest)
- npm
- A CoinGecko API key

Copy the environment template and fill in your own key locally:

```bash
cp .env.example .env
```

Set these values:

```bash
COINGECKO_API_KEY=your_key_here
COINGECKO_BASE_URL=https://pro-api.coingecko.com/api/v3
```

CoinGecko demo keys use the public API root instead:

```bash
COINGECKO_BASE_URL=https://api.coingecko.com/api/v3
```

The server chooses the authentication header matching the configured root: `x-cg-pro-api-key` for the Pro root and `x-cg-demo-api-key` for the demo root. The key is read only by server-side code. It is never sent to the browser, written into receipts, or added to request URLs.

Install and run:

```bash
npm ci
npm run dev
```

Open `http://localhost:3000`.

Production verification:

```bash
npm test
npm run build
npm run start
```

API discovery used during development:

```bash
npm run discover
```

The discovery script writes sanitized results to `evidence/discovery.json`. Its `verifiedAssets` list means at least two wrappers returned a price, not that both pass comparison thresholds. Do not commit a real `.env` or key.

## How CoinGecko API is used

CoinGecko is the core market-data source:

1. `GET /rwas/list` retrieves supported real-world assets and validates the selector options.
2. `GET /rwas/{id}?tokens=true&tokenized_market_data=true` retrieves the selected underlying, its wrapper tokens, issuer details, and chain contract platforms.
3. `GET /onchain/networks/solana/tokens/{token_address}/pools?include=base_token,quote_token,dex&page=1&sort=h24_volume_usd_liquidity_desc` retrieves ranked top Solana pools for each exact wrapper mint.
4. On demand, `/api/analysis?rwaId=gold&history=1` also requests `GET /onchain/networks/solana/pools/{address}/ohlcv/hour` for observed primary pools with volume data. The `token` parameter is the exact mint, including when the wrapper is the quote token. Hourly receipts appear in the corresponding wrapper drawer.

History uses the currently eligible pools, not a reconstruction of past liquidity. Each point is the high minus low USD close divided by the median close times 10,000. Timestamps identify the start of each completed UTC hour. All eligible mints must have a positive close and positive volume at that timestamp. Missing hours are not interpolated. A history failure does not change the current verdict. Adjusting liquidity settings also recalculates the chart without network requests.

Responses are runtime-validated before use. Null, empty, non-finite, non-numeric, zero or negative prices are treated as unusable rather than converted into zero or a successful result. A failed pool request marks only that wrapper as `API_ERROR`; successful wrappers remain visible.

Every server response includes evidence receipts with the endpoint path, query parameters, HTTP status, timestamp, duration, relevant raw response data, and a copyable curl command using `$COINGECKO_API_KEY` rather than a real key.

## How Solana is used

WrapperLens meaningfully uses Solana contract and pool data rather than treating Solana as a label:

- The wrapper's exact `platforms.solana` mint is taken from the CoinGecko RWA response.
- The Solana mint is queried through CoinGecko's onchain pool endpoint.
- The app displays the mint and primary pool with Solscan links.
- Pool price, reserve, 24-hour volume, pool creation time where available, and DEX identity come from Solana pool records.
- The primary pool is the highest-valid-reserve pool among returned pools with a valid positive token price.

The endpoint returns ranked top pools, not guaranteed complete coverage. WrapperLens therefore labels reserve as **primary pool reserve** and never sums or presents it as total Solana liquidity.

## How it works

1. The browser selects a verified RWA and calls a same-origin Next.js route.
2. The server retrieves the RWA wrapper list from CoinGecko.
3. Each wrapper with `platforms.solana` is queried through the Solana onchain pools endpoint.
4. Deterministic TypeScript functions select primary pools, reject unusable rows, calculate the median reference, deviations, spread, statuses, and verdict.
5. The client renders the table and evidence drawer without receiving the CoinGecko key.

## Architecture overview

- Next.js App Router
- React and TypeScript
- Server-side Route Handlers in `app/api`
- CoinGecko transport and response validation in `lib/coingecko.ts`
- Deterministic calculations in `lib/analysis.ts`
- Client dashboard in `components/dashboard.tsx`
- Vitest tests in `tests/analysis.test.ts`
- No database, authentication, wallet connection, transaction execution, or trading agent

The browser calls only same-origin route handlers. CoinGecko authentication stays on the server.

## Stack

- Frontend: Next.js App Router, React, TypeScript, plain CSS
- Backend: Next.js Route Handlers
- Data: CoinGecko RWA endpoints and CoinGecko onchain Solana pool endpoint
- Chain context: Solana mints, pools, DEX identifiers, and Solscan links
- Tests: Vitest
- Infrastructure: Railway deployment; no database, auth system, wallet integration, or transaction execution

## Calculation methodology

Default product thresholds:

- Minimum primary-pool reserve: `$50,000`
- Minimum primary-pool 24-hour volume: `$10,000`
- Outlier review distance: `5%`
- Minimum displayed spread: `25 basis points`

These thresholds are display and comparison rules, not universal claims about liquidity or safety. The simulator offers $10K/$50K/$100K/$500K reserve and $1K/$10K/$50K 24h volume minimums. Coverage counts distinct eligible Solana mints divided by all distinct Solana mints, not all issuer listings. Insights are generated by fixed rules.

The deterministic calculation is:

1. Require a Solana mint and at least one returned Solana pool. Query each distinct mint once. Keep repeated mint listings visible as `DUPLICATE_MINT`, but do not count them a second time.
2. Consider pools with a finite positive token price.
3. Select the pool with the highest valid reserve.
4. Require valid price, reserve, and volume, then apply the displayed thresholds.
5. Calculate a preliminary unweighted median across initially eligible wrappers.
6. Flag prices approximately 5% or more away from that median as `PRICE_OUTLIER`.
7. Flag prices close to recognizable ratios, including `31.1035x`, `32.1507x`, and simple integer or fractional share ratios, as `POSSIBLE_UNIT_MISMATCH`.
8. Exclude outliers and possible unit mismatches from the final reference.
9. Calculate the final reference as the median of the remaining eligible prices.
10. Calculate each included row as:

```text
deviationBps = ((wrapperPrice - referencePrice) / referencePrice) * 10000
```

The verdict is deterministic:

- `INSUFFICIENT_DATA`: fewer than two usable wrappers remain
- `REVIEW_REQUIRED`: unit mismatch, substantial outlier, or source failure makes comparison unreliable
- `COMPARABLE_SPREAD`: at least two usable wrappers remain and the high-low spread is at least 25 bps
- `NO_CLEAR_SPREAD`: at least two usable wrappers remain and the high-low spread is below 25 bps

No LLM calculates prices, medians, spreads, reserves, volumes, statuses, or verdicts.

## Evidence model

Filter **All**, **Eligible**, or **Excluded** without recalculating the reference. Select a row, its **Receipt** button, or a price-range endpoint to inspect the evidence. Solscan links open separately. Press Escape to close the drawer.

Each receipt contains:

- wrapper and underlying identity
- issuer details when returned
- Solana mint and primary-pool Solscan links
- exact source values used in calculations
- preliminary median, final reference, inclusion decision, distance, and matched ratio
- exclusion reasons
- endpoint paths and query parameters
- HTTP status, request timestamp, and duration
- relevant raw response objects
- copyable curl commands with placeholder environment variables

![Evidence drawer](public/screenshots/evidence-drawer.png)

## What is live vs. next

**Live now**

- Live CoinGecko RWA wrapper retrieval across ten discovery-verified assets
- Exact Solana mint extraction from RWA responses
- Live Solana top-pool retrieval
- Deterministic eligibility, reference-price, spread, status, and verdict calculations
- Evidence receipts with raw response objects and copyable placeholder-key curl commands
- Loading, empty-data, partial-data, upstream-error, and rate-limit states

**Not in this MVP**

- Trading, wallet connection, transaction execution, or autonomous agents
- Underlying-stock spot comparison, dividend adjustment, issuer ranking, or historical liquidity reconstruction
- Automatic correction of possible unit mismatches
- Complete Solana liquidity coverage; only ranked top pools returned by the API are examined

## Verify it

| Claim | How to verify | Evidence |
|---|---|---|
| RWA wrappers come from CoinGecko | Open a row receipt and inspect the RWA detail request and raw response | `/rwas/{id}?tokens=true&tokenized_market_data=true` receipt |
| Solana pool figures are observed onchain pool data | Compare the row's price, reserve, and volume with the raw pool object | `/onchain/networks/solana/tokens/{mint}/pools` receipt |
| Calculations are deterministic | Run `npm test` | Vitest cases for eligibility, decimal boundaries, mint identity, and receipts |
| Discovery used real API responses | Inspect `evidence/discovery.json` or rerun `npm run discover` with your own key | sanitized discovery evidence |
| The app builds from a clean checkout | Run `npm ci && npm test && npm run build` | verified during development |
| API keys are not exposed | Inspect receipts and browser responses; curl examples use `$COINGECKO_API_KEY` | placeholder-only evidence output |

## Known limitations

- Ranked top pools are not complete pool coverage.
- No underlying-stock spot-price comparison is included in this MVP.
- No dividend adjustment is included.
- Possible unit mismatches are flagged, not automatically corrected.
- History covers the previous 24 complete hours, not 30 days.
- Results are market observations, not financial advice or execution recommendations.
- Some issuers or wrapper entries may lack complete contract, issuer, price, reserve, or volume data; those rows stay visible with explicit statuses.

## What was built from 1 December 2026 onward

This project was newly built from 1 December 2026 onward for the hackathon submission. The implementation, product copy, UI, calculation code, tests, discovery evidence, and documentation in this repository were created for WrapperLens and are not copied from prior winning projects or their repositories.

Prior public project pages were used only as high-level product-design inspiration: group wrappers under one underlying, expose missing-data and unit-mismatch risk, keep issuer and liquidity context beside prices, prefer deterministic incomplete-data outcomes over guesses, and attach evidence records to conclusions.

## Tests and build commands

```bash
npm test          # deterministic calculation and parsing tests
npm run lint      # Oxlint for TypeScript and React
npm run build     # production build
npm run start     # production server
npm run discover  # live RWA/Solana endpoint discovery, requires a key
```

The tests cover medians, basis-point deviations, missing and invalid prices, null liquidity values, primary-pool selection, missing Solana contracts, empty pool sets, unit-ratio detection, outlier exclusion, insufficient data, low-spread verdicts, comparable spreads, partial upstream failure, and receipt key hygiene.

## Evidence and demo materials

- Sanitized discovery evidence: [`evidence/discovery.json`](evidence/discovery.json)
- Demo video: [`public/demo/wrapperlens-demo.mp4`](public/demo/wrapperlens-demo.mp4)
- Dashboard screenshot: [`public/screenshots/dashboard.png`](public/screenshots/dashboard.png)
- Evidence-drawer screenshot: [`public/screenshots/evidence-drawer.png`](public/screenshots/evidence-drawer.png)

## AI and third-party attribution

- Price data by [CoinGecko](https://www.coingecko.com/).
- On-chain data provided by [GeckoTerminal](https://www.geckoterminal.com/).
- Devin AI assisted with implementation, tests, documentation, and verification under the project brief.
- The demo voiceover is AI-generated and is disclosed in the video end card.
- Prior public hackathon project pages were used only for high-level design lessons; no code, branding, UI, text, methodology descriptions, or repositories were copied.
- No market data, spread, liquidity figure, or verdict in the live interface is fabricated or generated by an LLM.

## License

This project is released under the [MIT License](LICENSE).

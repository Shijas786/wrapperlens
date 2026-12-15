# WrapperLens

**Compare tokenized real-world-asset wrappers using Solana market data, with evidence behind every number.**

WrapperLens is an original hackathon web application for inspecting multiple tokenized wrappers of the same real-world asset. It groups wrappers by underlying asset, checks whether each wrapper has a Solana contract, observes ranked Solana pool data, calculates a deterministic reference price and spread, and keeps the source records available beside every displayed figure.

The product intentionally avoids trading instructions. It does not call any wrapper a best buy, safe asset, undervalued asset, or arbitrage opportunity.

![WrapperLens dashboard](public/screenshots/dashboard.png)

## Setup and local development

Requirements:

- Node.js 22 or later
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
npm install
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

The discovery script writes sanitized results to `evidence/discovery.json`. Do not commit a real `.env` or key.

## How CoinGecko API is used

CoinGecko is the core market-data source:

1. `GET /rwas/list` retrieves supported real-world assets and validates the selector options.
2. `GET /rwas/{id}?tokens=true&tokenized_market_data=true` retrieves the selected underlying, its wrapper tokens, issuer details, and chain contract platforms.
3. `GET /onchain/networks/solana/tokens/{token_address}/pools?include=base_token,quote_token,dex&page=1&sort=h24_volume_usd_liquidity_desc` retrieves ranked top Solana pools for each exact wrapper mint.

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

## Calculation methodology

Default product thresholds:

- Minimum primary-pool reserve: `$50,000`
- Minimum primary-pool 24-hour volume: `$10,000`
- Outlier review distance: `5%`
- Minimum displayed spread: `25 basis points`

These thresholds are display and comparison rules, not universal claims about liquidity or safety.

The deterministic calculation is:

1. Require a Solana mint and at least one returned Solana pool.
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

Selecting any table row opens an evidence drawer containing:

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

## Known limitations

- Ranked top pools are not complete pool coverage.
- No underlying-stock spot-price comparison is included in this MVP.
- No dividend adjustment is included.
- Possible unit mismatches are flagged, not automatically corrected.
- There is no 30-day or historical analysis in this MVP.
- Results are market observations, not financial advice or execution recommendations.
- Some issuers or wrapper entries may lack complete contract, issuer, price, reserve, or volume data; those rows stay visible with explicit statuses.

## What was built from 1 December 2026 onward

This project was newly built from 1 December 2026 onward for the hackathon submission. The implementation, product copy, UI, calculation code, tests, discovery evidence, and documentation in this repository were created for WrapperLens and are not copied from prior winning projects or their repositories.

Prior public project pages were used only as high-level product-design inspiration: group wrappers under one underlying, expose missing-data and unit-mismatch risk, keep issuer and liquidity context beside prices, prefer deterministic incomplete-data outcomes over guesses, and attach evidence records to conclusions.

## Tests and build commands

```bash
npm test          # deterministic calculation and parsing tests
npm run build     # production build
npm run start     # production server
npm run discover  # live RWA/Solana endpoint discovery, requires a key
```

The tests cover medians, basis-point deviations, missing and invalid prices, null liquidity values, primary-pool selection, missing Solana contracts, empty pool sets, unit-ratio detection, outlier exclusion, insufficient data, low-spread verdicts, comparable spreads, partial upstream failure, and receipt key hygiene.

## Evidence and demo materials

- Sanitized discovery evidence: [`evidence/discovery.json`](evidence/discovery.json)
- Three-minute demo script: [`docs/demo-script.md`](docs/demo-script.md)
- Dashboard screenshot: [`public/screenshots/dashboard.png`](public/screenshots/dashboard.png)
- Evidence-drawer screenshot: [`public/screenshots/evidence-drawer.png`](public/screenshots/evidence-drawer.png)

## Attribution

Price data by [CoinGecko](https://www.coingecko.com/). On-chain data provided by [GeckoTerminal](https://www.geckoterminal.com/).

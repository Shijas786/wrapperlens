# WrapperLens three-minute demo script

## 0:00–0:20 — Problem

"Tokenized real-world assets often exist in several wrappers issued by different organizations. They are meant to represent the same underlying asset, but their observed prices and trading conditions can differ. WrapperLens compares those wrappers on Solana while keeping the evidence behind every number one click away."

## 0:20–0:50 — Live workflow

"Here is the live dashboard. I select Gold, NVIDIA, or the S&P 500 ETF wrapper group and refresh live data. The table shows each wrapper, issuer, exact Solana mint, primary Solana pool, observed pool price, primary-pool reserve, and 24-hour volume. Rows without a Solana mint, without pools, or below the displayed thresholds remain visible instead of being silently removed."

## 0:50–1:20 — Insight

"The summary cards show how many Solana wrappers were found, how many survived the deterministic eligibility rules, the median reference price, the observed high-low spread, and the final verdict. This is not a trading recommendation. It is a reproducible market observation using explicitly displayed thresholds."

## 1:20–1:50 — Evidence

"Opening a receipt shows the exact source values used in the calculation. For example, this displayed observed pool price can be traced to the raw Solana pool response below. The receipt also includes the endpoint path, query parameters, HTTP status, request time, and a curl command that uses an environment-variable placeholder rather than exposing a real API key."

## 1:50–2:20 — Solana integration

"Solana is not just a tag in the interface. The exact mint comes from the RWA wrapper response, the pool record comes from the Solana onchain endpoint, and both the mint and primary pool link to Solscan. The reserve label is deliberately narrow: it is the selected primary pool reserve, not a claim about total Solana liquidity."

## 2:20–2:45 — Reliability

"The comparison is designed to refuse weak conclusions. Missing prices stay missing, failed requests affect only the failed wrapper, low-liquidity rows are excluded with reasons, possible unit mismatches are flagged rather than corrected, and fewer than two comparable wrappers produce INSUFFICIENT_DATA. Outliers and source problems produce REVIEW_REQUIRED."

## 2:45–3:00 — Close

"WrapperLens provides deterministic, source-backed observations of tokenized real-world-asset wrappers on Solana. It shows what was observed, what was excluded, and exactly which API records support each number, without turning incomplete market data into unsupported trading advice."

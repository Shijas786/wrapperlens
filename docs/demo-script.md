# WrapperLens three-minute demo script

## 0:00–0:20 — Problem

"Tokenized real-world assets often exist in several wrappers issued by different organizations. They are meant to represent the same underlying asset, but their observed prices and trading conditions can differ. WrapperLens compares those wrappers on Solana while keeping the evidence behind every number one click away."

## 0:20–0:50 — Live workflow

"Here is the live dashboard. I select Gold, NVIDIA, or the S&P 500 ETF wrapper group and refresh live data. The table shows each wrapper, issuer, exact Solana mint, primary Solana pool, observed pool price, primary-pool reserve, and 24-hour volume. Rows without a Solana mint, without pools, or below the displayed thresholds remain visible instead of being silently removed."

## 0:50–1:20 — Insight

"Compare assets shows all three snapshots side by side. The coverage bar tells us how many distinct Solana mints qualified, and why others didn’t. Watch what happens when I change minimum volume. The comparison recalculates from the same pool observations, without fetching new prices. Reset puts us back at the default thresholds."

## 1:20–1:50 — Evidence

"Opening a receipt shows the exact source values used in the calculation. For example, this displayed observed pool price can be traced to the raw Solana pool response below. The receipt also includes the endpoint path, query parameters, HTTP status, request time, and a curl command that uses an environment-variable placeholder rather than exposing a real API key."

## 1:50–2:20 — Solana integration

"Load history refreshes the selected asset and checks the last 24 complete hours for these Solana mints. Each bar compares closes from the same hour across all currently eligible pools. A missing trade leaves a gap. We are not assuming that today’s liquidity was available yesterday."

## 2:20–2:45 — Reliability

"The comparison is designed to refuse weak conclusions. Missing prices stay missing, failed requests affect only the failed wrapper, low-liquidity rows are excluded with reasons, possible unit mismatches are flagged rather than corrected, and fewer than two comparable wrappers produce INSUFFICIENT_DATA. Outliers and source problems produce REVIEW_REQUIRED."

## 2:45–3:00 — Close

"I can copy the insight or download a card with the comparison, its timestamp, and the rules behind it. That’s WrapperLens: same asset, different wrappers, and evidence for the gap."

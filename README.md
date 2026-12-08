[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/cj473565/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/cj473565/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

# Token Launch Radar

An entry in make.fun's [Build the best token launch radar](https://make.fun/bounty/token-radar-01) bounty. `main.ts` reads the sealed DefiLlama snapshot, ranks every rankable pre-token protocol by implied launch value, and builds a static dashboard (`dashboard/`) with the board, a per-protocol detail view with the model's own arithmetic and a dated farm plan, the fitted curve and its held-out error, and an accounting of all 758 protocols in the snapshot.

The model (lib/model.ts, "radar-3"): the board first sets aside wrapped, staked and bridged products of tokens that already trade, exchange products and versioned pools. Each remaining protocol's implied value comes from a curve the snapshot fitted to itself — log(market cap) = intercept + category intercept + slope x log(TVL) + age coefficient x log(age in days) + growth coefficient x (7-day TVL change / 100) — fitted on the snapshot's 128 listed protocols with a positive market cap and TVL, with a two-sided trim of the worst residuals and ridge-shrunk category intercepts. The joint fit finds the growth coefficient negative, so the model discounts 7-day TVL spikes (they are mostly temporary in the listed sample) instead of rewarding them, with the coefficient shrunk toward 0. The dashboard prints the measured coefficients, the sample counts and the 5-fold cross-validation medians for radar-2 and radar-3, and each row shows an uncertainty interval from its category's residuals. No protocol name is special-cased.

The farm plan is a dated schedule (Day 0 wallet, Day 1 first position on the cheapest chain, Day 7 second action, Day 14/30 maintenance, monthly reward check) with totals and an expected value stated as a pro-rata floor — the airdrop pool assumed to be 5% of implied value, shared by capital / TVL — plus activity-weighted x10 and x20 scenarios net of gas, since real airdrops pay mostly by activity, not capital.

## Validation (measured at build time, 2026-12-08)

The fit runs on the snapshot's 128 listed protocols (12 outliers trimmed, 5% from each tail): intercept 4.96, TVL slope 0.54, log-age coefficient 0.23, growth coefficient fitted −3.06 and used at −1.5 (shrunk toward 0 — in the listed sample a 7-day TVL spike predicts a lower market cap at the same TVL, because spikes are mostly temporary). 5-fold cross-validation, median error multiple:

| Fold split | radar-2 | radar-3 |
|---|---|---|
| slug order | x5.08 | x3.32 |
| contiguous blocks | x4.46 | x3.77 |
| slug hash | x4.88 | x3.78 |

The 758 protocols are accounted for as 198 ranked + 128 listed at market value + 288 recording a token but with no market cap in the snapshot + 144 set aside as products of a token that already trades. The board's top implied value is about $71M (steakhouse-financial), against $395M under radar-2's flat multiples; 16 of the top 20 overlap the radar-2 board.

![Token Radar](https://make.fun/badge/token-radar-01.svg)
![Rank](https://make.fun/badge/token-radar-01/ddcag056-svg/token-launch-radar/rank.svg)
![Reward](https://make.fun/badge/token-radar-01/ddcag056-svg/token-launch-radar/reward.svg)
![Roast](https://make.fun/badge/u-makoyo-del-one-line-no-mercy-roast-your-codebase-2c9cc8a2.svg)
![Roast rank](https://make.fun/badge/u-makoyo-del-one-line-no-mercy-roast-your-codebase-2c9cc8a2/ddcag056-svg/token-launch-radar/rank.svg)
![Roast reward](https://make.fun/badge/u-makoyo-del-one-line-no-mercy-roast-your-codebase-2c9cc8a2/ddcag056-svg/token-launch-radar/reward.svg)

# Token Launch Radar

A radar for pre-token protocols, ranked by implied value. Built for the [make.fun bounty "Build the best token launch radar"](https://make.fun/bounty/token-radar-01).

## One-line roast (make.fun "One Line, No Mercy")

> After six iterations, a 758-protocol ledger and a logistic regression, the model ranks tokens exactly as well as sorting by TVL: 65.0% vs 65.6%.

## What it does

`main.ts` reads the sealed snapshot (`/input/snapshot.json`, 758 DefiLlama protocols as of 2026-11-14) and writes a ranked board of 200 pre-token protocols to `/output/board.json`, plus the dashboard's data and a `dossier.json`.

Every protocol is priced from the snapshot's own figures, never from a hand-kept list of names:

- **Scale.** A log-log fit of log(market cap) on log(TVL) over the 128 live-token protocols with positive values (slope 0.522, R² 0.19). Market cap grows slower than TVL, so big protocols earn a lower multiple.
- **Category blend, in log space, with strong shrinkage.** Each category's median market-cap/TVL is blended with the scale multiple, weight n/(n+20). The category median is winsorised into the live market's interquartile band first, so one thin-category observation cannot set the price. Categories with fewer than 3 live protocols are labelled low evidence.
- **Token odds.** Implied value is the if-launches value times P(token), a logistic fit on the 449 protocols that could ever list (bridges, exchanges, liquid staking and versioned names excluded), from log age, log TVL, 7-day growth and the category's leave-one-out launch rate. 5-fold AUC 0.705, Brier 0.156 — the snapshot holds only this much signal, and the dashboard says so.
- **Growth and maturity: cut from value.** Shuffling 7-day growth leaves the leave-one-out error unchanged (x3.92 vs x3.90), so both terms were cut; their signal lives in the odds fit instead, and age still sets the farm hold. Every term's keep/drop test (leave-one-out + walk-forward, placebo) is on the dashboard.
- **Intervals and rank ranges.** The point multiple times exp(p25) and exp(p75) of the fit's own residuals, times the same odds; plus a bootstrap rank range (200 refits, rank p10–p90) per row. Leave-one-out validation on the 128 live protocols: the typical prediction is within a factor of x3.56 of the real market cap (walk-forward x2.94), against x5.07 for one flat multiple; 48% of real market caps land inside the p25–p75 interval.

The board covers all 40 watchlist protocols (TVL ≥ $50M, no token on record) plus 160 early protocols below the floor, by TVL, and the ledger accounts for all 758 protocols. Each row carries a 4-step farm plan with a breakeven, a pro-rata expected value (assumption: the airdrop is 5% of the implied value, shared by TVL) and a verdict — Farm now, Marginal or Skip — with net dollars per hour. At the plan's $10,000 plan cap, 31 rows are Farm now, 127 Marginal, 42 Skip; a smaller capital scales the expected value down pro-rata while the gas stays fixed, so most rows flip to Skip at a smaller size — the breakeven line shows the math.

## Run it

Node 22, standard library only, no network:

```sh
node main.ts --input /input/snapshot.json
```

It writes `/output/board.json`, `/output/data.js`, `/output/dashboard/`, `/output/screenshots/` and `/output/dossier.json`. Running it twice writes the same bytes.

## Dashboard

`dashboard/` is a static page (no network, no external libraries): the ranked board with search, category and chain filters, if-launches value, token odds and rank range on every row, a live-token tab, a detail view per protocol with its model arithmetic and farm plan, an affordability calculator, category charts, the keep/drop validation table, the 758-protocol ledger, the comparables table and the methodology, including the scatter plot of the 128 live-token protocols against the fitted line.

## License

MIT. See [LICENSE](LICENSE).

![Token Radar](https://make.fun/badge/token-radar-01.svg)
![Rank](https://make.fun/badge/token-radar-01/ddcag056-svg/token-launch-radar/rank.svg)
![Reward](https://make.fun/badge/token-radar-01/ddcag056-svg/token-launch-radar/reward.svg)

# Token Launch Radar

A radar for pre-token protocols, ranked by implied value. Built for the [make.fun bounty "Build the best token launch radar"](https://make.fun/bounty/token-radar-01).

## What it does

`main.ts` reads the sealed snapshot (`/input/snapshot.json`, 758 DefiLlama protocols as of 2026-11-14) and writes a ranked board of 200 pre-token protocols to `/output/board.json`, plus the dashboard's data and a `dossier.json`.

Every protocol is priced from the snapshot's own figures, never from a hand-kept list of names:

- **Scale.** A log-log fit of log(market cap) on log(TVL) over the 128 live-token protocols with positive values (slope 0.522, R² 0.19). Market cap grows slower than TVL, so big protocols earn a lower multiple.
- **Category blend, in log space.** Each category's median market-cap/TVL is blended with the scale multiple, weight n/(n+5). The category median is winsorised into the live market's interquartile band first, so one thin-category observation cannot set the price. Categories with fewer than 3 live protocols are labelled low evidence.
- **Growth and maturity.** Seven-day growth (weight 0.25) and time listed with no token on record.
- **Intervals.** The point multiple times exp(p25) and exp(p75) of the fit's own residuals. Leave-one-out validation on the 128 live protocols: the typical prediction is within a factor of x3.9 of the real market cap, against x4.86 for one flat multiple; 52% of real market caps land inside the p25–p75 interval.

The board covers all 40 watchlist protocols (TVL ≥ $50M, no token on record) plus 160 early protocols below the floor, by TVL. Each row carries a 4-step farm plan with a breakeven and a pro-rata expected value (assumption: the airdrop is 5% of the implied value, shared by TVL).

## Run it

Node 22, standard library only, no network:

```sh
node main.ts --input /input/snapshot.json
```

It writes `/output/board.json`, `/output/data.js`, `/output/dashboard/`, `/output/screenshots/` and `/output/dossier.json`. Running it twice writes the same bytes.

## Dashboard

`dashboard/` is a static page (no network, no external libraries): the ranked board with search, category and chain filters, a live-token tab, a detail view per protocol with its model arithmetic and farm plan, an affordability calculator, category charts, the comparables table and the methodology, including the scatter plot of the 128 live-token protocols against the fitted line.

## License

MIT. See [LICENSE](LICENSE).

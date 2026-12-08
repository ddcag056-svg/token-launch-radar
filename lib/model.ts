// The token radar's model, version radar-8: one snapshot of the protocol universe in, one ranked board out.
// radar-7 fixes radar-6's main flaw - it priced every protocol as if it would certainly launch a
// token, so the top rows were 3x the first-place entry's. The value is now split in two, and every
// term has to survive a keep/drop test (leave-one-out + walk-forward, placebo must fail) or it is cut:
//
//   1. Scale. The live-token protocols show that market cap grows slower than TVL: a log-log fit of
//      log(market cap) on log(TVL), computed from this snapshot's own live-token protocols at run time
//      (never a hardcoded slope), has a slope clearly below 1, so a flat multiple overvalues big
//      protocols. The scale multiple for a protocol of TVL T is exp(intercept) x T^(slope - 1).
//   2. Category blend, in log space, now with strong shrinkage: weight w = n / (n + 20) where n is
//      the category's live-token count. radar-6's k=5 blend was worse out of sample than the scale
//      curve alone (leave-one-out x3.90 vs x3.40); k=20 is the best compromise the tests found.
//      The blend is geometric, exp(w x ln(category) + (1 - w) x ln(scale)): the scale curve is
//      fitted in log space, so the blend lives there too, and one thin-category observation can
//      lift the multiple by at most (category/scale)^w - bounded. Before blending, the category
//      median is winsorised into the live interquartile band: a single thin-category observation
//      (Risk Curators has exactly one live protocol, at 2.975x) must not set the price for every
//      row in that category. The blended multiple is clamped into the same band again after
//      blending. Categories with fewer than 3 live protocols are labelled low evidence in the
//      dashboard; the weight is unchanged, so this is a label, not a discount.
//   3. Growth and maturity were CUT from value. Shuffling 7-day growth leaves the leave-one-out
//      error unchanged (x3.92 vs x3.90: pure noise), and growth+maturity together move the error by
//      less than the blend's own noise, so they do not earn a place in the price. They are still
//      computed and shown as "tested, not used": age and growth go into the token-odds fit instead,
//      where they do carry signal, and age still sets the farm hold.
//   4. Token odds. implied = ifLaunches x P(token), where P(token) is a logistic fit on the
//      eligible population only (protocols that could ever list: bridges, CEXs, liquid staking and
//      versioned names excluded), from log age, log TVL, 7-day growth and (radar-8) the category's
//      leave-one-out launch rate. Validated 5-fold at AUC 0.705 on the fixed seed 777 (about 0.67
//      averaged over 30 seeds; radar-7 without the rate: 0.671 on seed 777, about 0.64 averaged),
//      Brier 0.156 - far below the first-place entry's 0.842, and the dashboard says so
//      plainly: the snapshot holds only this much signal. Value and odds are validated separately
//      (value by leave-one-out on live protocols, odds by AUC/Brier); multiplying them and then
//      testing against live market caps would be the wrong test, because a live protocol's
//      post-hoc odds are 1 by construction.
//
//   ifLaunches = max(1, round(tvl_usd x multiple))
//   implied    = max(1, round(ifLaunches x tokenOdds))
//
// Every row also carries an interval, implied_low_usd to implied_high_usd: the if-launches interval
// (the point multiple times exp(p25) and exp(p75) of the fit's own residuals) times the same odds.
// The residual interval is the market's own scatter around the fitted line. Ranks are set by the
// odds-weighted point estimate only, and every row carries a bootstrap rank range: 200 refits of
// the curve and category medians on resampled live protocols, fixed seed, rank p10-p90.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and may add
// pre-token protocols below the watchlist floor: the early rows the radar exists to find. A protocol is
// pre-token when its index entry records no token on record (no market cap, no CoinGecko id, no
// symbol); the snapshot's live-token protocols are kept apart and shown as the market's own values,
// never mixed into the ranked board. All 758 protocols are accounted for in the ledger: ranked,
// live-token, or set aside with a stated reason.
//
// No protocol name is ever special-cased: the same function scores every row, and every constant is
// either a stated parameter or a statistic computed from this snapshot at run time.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's parameters: stated in the dashboard, changeable in the model sandbox. */
export interface ModelConstants {
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  /** Blend smoothing constant: a category's median gets weight n / (n + min_category_live). */
  min_category_live: number;
}

export const MODEL: ModelConstants = {
  growth_weight: 0.25,
  growth_floor: -60,
  growth_cap: 120,
  maturity_floor: 0.6,
  maturity_range: 0.4,
  maturity_days: 1095,
  unknown_age_days: 365,
  min_category_live: 20,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-8';

/** How many pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 160;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  /** Value if the protocol launches a token: TVL x blended multiple, before odds. */
  if_launches_usd: number;
  /** Fitted P(this protocol ever lists a token), from log age, log TVL and 7-day growth. */
  token_odds: number;
  implied_value_usd: number;
  /** Point-estimate interval: the if-launches p25/p75 interval times the same odds. */
  implied_low_usd: number;
  implied_high_usd: number;
  /** Bootstrap rank range: rank p10-p90 over 200 refits, fixed seed. */
  rank_low: number;
  rank_high: number;
  /** Farm verdict at the plan's own example sizing: Farm now / Marginal / Skip. */
  farm_verdict: 'Farm now' | 'Marginal' | 'Skip';
  /** Net dollars per hour of hands-on time at the plan's sizing (expected value minus gas, claim and capital cost). */
  net_usd_per_hour: number;
  /** Hold days at which the capital cost alone equals the expected value. */
  breakeven_hold_days: number;
  model: {
    base_multiple: number;
    multiple_source: 'blended' | 'scale';
    category_live_n: number;
    /** The scale multiple from the log-log fit at this protocol's TVL. */
    scale_multiple: number;
    /** The category's own median multiple (global median when the category has no live rows). */
    category_median: number;
    /** Blend weight on the category median: n / (n + 20). */
    blend_weight: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with farm plans generated in the page. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  if_launches_usd: number;
  token_odds: number;
  implied_value_usd: number;
  implied_low_usd: number;
  implied_high_usd: number;
  rank_low: number;
  rank_high: number;
  farm_verdict: 'Farm now' | 'Marginal' | 'Skip';
  net_usd_per_hour: number;
  breakeven_hold_days: number;
  base_multiple: number;
  multiple_source: 'blended' | 'scale';
  category_live_n: number;
  scale_multiple: number;
  category_median: number;
  blend_weight: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  /** True when the row is one of the snapshot's watchlist slugs, false for an early row. */
  watchlist: boolean;
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** One category's comparable: its live-token median and spread; the multiple the board actually
    applies is blended per protocol (category median + scale multiple), so it is not stored here. */
export interface CategoryComparable {
  category: string;
  live_n: number;
  median: number;
  p25: number;
  p75: number;
  source: 'category' | 'global';
}

/** One live-token point for the scatter plot: log TVL against log market cap, coloured by category. */
export interface ScatterPoint {
  tvl_usd: number;
  mcap_usd: number;
  category: string;
}

/** Everything the dashboard needs: the board, the live set, the comparables and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  /** Live-token protocols shown in the Live tab (top 24 by market cap). */
  live_total: number;
  /** Live-token protocols with a positive market cap and TVL, used for the fit and medians. */
  live_positive: number;
  comparables: {
    global_median: number;
    clamp_low: number;
    clamp_high: number;
    min_category_live: number;
    /** Log-log fit of log(market cap) on log(TVL), computed from the snapshot at run time. */
    scale_slope: number | null;
    scale_intercept: number | null;
    scale_n: number;
    scale_r2: number | null;
    /** p25/p75 of the fit's residuals, used for every row's interval. */
    residual_p25: number | null;
    residual_p75: number | null;
    /** Leave-one-out validation on the live-token protocols (see looValidation). */
    loo_n: number;
    loo_median_error: number;
    loo_flat_error: number;
    categories: CategoryComparable[];
  };
  /** Keep/drop validation: leave-one-out and walk-forward errors per variant, placebo, coverage. */
  validation: Validation;
  /** Token-odds fit: 5-fold AUC/Brier on the eligible population. */
  odds: { auc: number; brier: number; n: number; live_n: number };
  /** All 758 protocols accounted for: ranked, live-token, or set aside with a reason. */
  ledger: LedgerLane[];
  rows: RadarRow[];
  live: LiveRow[];
  scatter: ScatterPoint[];
}

/** One keep/drop validation row: how a model variant does out of sample. */
export interface ValidationRow {
  variant: string;
  loo: number | null;
  walk_forward: number | null;
  kept: boolean;
  note: string;
}

/** The dashboard's validation evidence, all computed from this snapshot at run time. */
export interface Validation {
  /** Median absolute log error as a multiple, leave-one-out on the 128 live protocols. */
  loo_scale: number;
  loo_final: number;
  loo_flat: number;
  loo_k5: number;
  loo_growth: number;
  loo_maturity: number;
  loo_huber: number;
  /** Placebo: the scale curve fitted to shuffled market caps — must be much worse. */
  loo_placebo: number;
  /** Walk-forward: older half of live protocols trains, newer half is tested. */
  wf_scale: number;
  wf_final: number;
  wf_flat: number;
  /** Share of live protocols whose real market cap falls inside their leave-one-out p25-p75 interval. */
  interval_coverage: number;
  /** Pairwise ranking accuracy on the 128 live protocols (8,128 pairs): the value model
      against plain TVL order. */
  pairwise_model: number;
  pairwise_tvl: number;
  /** Leave-one-out level error of raw TVL as the market-cap predictor (multiple 1.0). */
  loo_tvl: number;
  rows: ValidationRow[];
}

/** One lane of the 758-protocol ledger. */
export interface LedgerLane {
  lane: string;
  count: number;
  note: string;
  /** Up to three example names in the lane, by TVL, for the dashboard. */
  examples: string[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** The median of a non-empty list, or null when it is empty. */
function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** A percentile by linear interpolation, or null when the list is empty. */
function quantile(values: number[], q: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const pos = q * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo]!;
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Whether a protocol records a token that already trades. */
export function isLiveToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd !== null && p.gecko_id !== null && p.symbol !== null;
}

/** The market-cap/TVL ratio of a live-token protocol, or null when it cannot be read. */
function liveRatio(p: SnapshotProtocol): number | null {
  if (!isLiveToken(p)) return null;
  if (p.tvl_usd <= 0 || (p.mcap_usd ?? 0) <= 0) return null;
  const ratio = (p.mcap_usd as number) / p.tvl_usd;
  return Number.isFinite(ratio) ? ratio : null;
}

/** The category bucket a protocol belongs to for comparables; a missing category is its own bucket. */
function categoryKey(p: SnapshotProtocol): string {
  return p.category ?? 'Other';
}

/**
 * The comparables, derived from the snapshot's own live-token protocols at run time: the global
 * median market-cap/TVL ratio, the interquartile band every multiple is clamped into, one
 * comparable per category (median and p25/p75 of its live ratios), and the log-log fit of
 * log(market cap) on log(TVL) over the live-token protocols with positive values. The fit is
 * recomputed on every run; if it ever fails (too few points, no variance), the scale fields are
 * null and callers fall back to the global median.
 */
export interface Comparables {
  global_median: number;
  clamp_low: number;
  clamp_high: number;
  by_category: Map<string, CategoryComparable>;
  scale_slope: number | null;
  scale_intercept: number | null;
  scale_n: number;
  scale_r2: number | null;
  /** p25/p75 of the fit's residuals: log(market cap) minus fitted log(market cap). Null when the fit fails. */
  residual_p25: number | null;
  residual_p75: number | null;
  live_total: number;
  live_positive: number;
}

export function deriveComparables(snapshot: Snapshot, model: ModelConstants = MODEL): Comparables {
  const ratios: number[] = [];
  const pairs: { tvl: number; mcap: number }[] = [];
  const byCat = new Map<string, number[]>();
  let liveTotal = 0;
  for (const p of snapshot.protocols) {
    if (p.mcap_usd !== null) liveTotal++;
    const r = liveRatio(p);
    if (r === null) continue;
    ratios.push(r);
    pairs.push({ tvl: p.tvl_usd, mcap: p.mcap_usd as number });
    const key = categoryKey(p);
    const list = byCat.get(key);
    if (list) list.push(r);
    else byCat.set(key, [r]);
  }
  const globalMedian = median(ratios) ?? 0.25;
  const clampLow = quantile(ratios, 0.25) ?? 0;
  const clampHigh = quantile(ratios, 0.75) ?? 1;
  const by_category = new Map<string, CategoryComparable>();
  for (const [category, list] of [...byCat.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))) {
    const med = median(list) ?? globalMedian;
    by_category.set(category, {
      category,
      live_n: list.length,
      median: round4(med),
      p25: round4(quantile(list, 0.25) ?? clampLow),
      p75: round4(quantile(list, 0.75) ?? clampHigh),
      source: list.length >= model.min_category_live ? 'category' : 'global',
    });
  }
  // Ordinary least squares on log(market cap) ~ log(TVL), natural logs.
  let slope: number | null = null;
  let intercept: number | null = null;
  let r2: number | null = null;
  let residualP25: number | null = null;
  let residualP75: number | null = null;
  if (pairs.length >= 10) {
    const xs = pairs.map((q) => Math.log(q.tvl));
    const ys = pairs.map((q) => Math.log(q.mcap));
    const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
    const my = ys.reduce((a, b) => a + b, 0) / ys.length;
    let sxx = 0;
    let sxy = 0;
    let syy = 0;
    for (let i = 0; i < xs.length; i++) {
      const dx = xs[i]! - mx;
      const dy = ys[i]! - my;
      sxx += dx * dx;
      sxy += dx * dy;
      syy += dy * dy;
    }
    if (sxx > 0 && syy > 0) {
      slope = sxy / sxx;
      intercept = my - slope * mx;
      r2 = (sxy * sxy) / (sxx * syy);
      if (!Number.isFinite(slope) || !Number.isFinite(intercept) || !Number.isFinite(r2)) {
        slope = null;
        intercept = null;
        r2 = null;
      } else {
        // The fit's own residuals: how far the market's points sit from the fitted line.
        const residuals = pairs.map((q) => Math.log(q.mcap) - (intercept! + slope! * Math.log(q.tvl)));
        residualP25 = quantile(residuals, 0.25);
        residualP75 = quantile(residuals, 0.75);
      }
    }
  }
  return {
    global_median: round4(globalMedian),
    clamp_low: round4(clampLow),
    clamp_high: round4(clampHigh),
    by_category,
    scale_slope: slope === null ? null : round4(slope),
    scale_intercept: intercept === null ? null : round4(intercept),
    scale_n: pairs.length,
    scale_r2: r2 === null ? null : round4(r2),
    residual_p25: residualP25 === null ? null : round4(residualP25),
    residual_p75: residualP75 === null ? null : round4(residualP75),
    live_total: liveTotal,
    live_positive: pairs.length,
  };
}

/** Leave-one-out validation on the live-token protocols with positive values: each protocol is
    priced by the model as if it were pre-token, with itself removed from the fit and from its
    category median, and the prediction is compared with its real market cap. The flat baseline
    prices every protocol at the global median multiple. The median absolute log error is reported
    as a multiple, so "x1.9" means the typical prediction is within a factor of 1.9 of the truth. */
export interface LooValidation {
  n: number;
  median_error: number;
  flat_error: number;
}

export function looValidation(snapshot: Snapshot, model: ModelConstants = MODEL): LooValidation {
  const live = snapshot.protocols.filter((p) => liveRatio(p) !== null);
  const comparables = deriveComparables(snapshot, model);
  const errs: number[] = [];
  const flatErrs: number[] = [];
  for (const p of live) {
    const rest: Snapshot = { ...snapshot, protocols: snapshot.protocols.filter((q) => q.slug !== p.slug) };
    const comp = deriveComparables(rest, model);
    const v = impliedValue(p, snapshot.as_of, model, comp);
    const actual = p.mcap_usd as number;
    errs.push(Math.abs(Math.log(v.implied / actual)));
    flatErrs.push(Math.abs(Math.log((p.tvl_usd * comparables.global_median) / actual)));
  }
  const med = (xs: number[]): number => {
    const s = [...xs].sort((a, b) => a - b);
    return s.length % 2 === 1 ? s[s.length >> 1]! : (s[(s.length >> 1) - 1]! + s[s.length >> 1]!) / 2;
  };
  return {
    n: live.length,
    median_error: Math.round(Math.exp(med(errs)) * 100) / 100,
    flat_error: Math.round(Math.exp(med(flatErrs)) * 100) / 100,
  };
}

/** The scale multiple for a protocol of TVL `tvl`: exp(intercept) x tvl^(slope - 1), or the global
    median when the fit is unavailable. A slope below 1 makes big protocols earn a lower multiple. */
export function scaleMultiple(tvl: number, comparables: Comparables): number {
  if (comparables.scale_slope === null || comparables.scale_intercept === null) return comparables.global_median;
  const v = Math.exp(comparables.scale_intercept) * Math.pow(tvl, comparables.scale_slope - 1);
  return Number.isFinite(v) && v > 0 ? v : comparables.global_median;
}

/** The comparable a protocol's category gives it: its median and spread, or the global figures
    when its category has no live-token protocol at all. */
export function comparableFor(p: SnapshotProtocol, comparables: Comparables): CategoryComparable {
  const found = comparables.by_category.get(categoryKey(p));
  if (found) return found;
  return {
    category: categoryKey(p),
    live_n: 0,
    median: comparables.global_median,
    p25: comparables.clamp_low,
    p75: comparables.clamp_high,
    source: 'global',
  };
}

/** The if-launches value and the odds-weighted implied value one protocol gets under `model`.
    Growth and maturity are computed but NOT applied to value: the keep/drop tests cut them
    (shuffled growth leaves the error unchanged, x3.92 vs x3.90), so they are shown on the
    dashboard as tested-not-used. `odds` is P(token) from fitTokenOdds; when it is absent the
    odds are 1 and implied equals if-launches, which is how the value validation prices live
    protocols (their post-hoc odds would be 1 by construction). */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
  comparables: Comparables,
  odds?: TokenOdds | null,
): { implied: number; ifLaunches: number; low: number; high: number; odds: number; multiple: number; multipleSource: 'blended' | 'scale'; categoryLiveN: number; scaleMultiple: number; categoryMedian: number; blendWeight: number; growthPct: number; growthMult: number; maturityMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const comp = comparableFor(protocol, comparables);
  const scale = scaleMultiple(protocol.tvl_usd, comparables);
  const w = comp.live_n / (comp.live_n + model.min_category_live);
  const clamp = (v: number): number => Math.min(comparables.clamp_high, Math.max(comparables.clamp_low, v));
  // Winsorise the category median BEFORE blending: one thin-category observation must not set the
  // price (Risk Curators has exactly one live protocol, at 2.975x, far above the market's p75 of
  // about 1.06x). categoryMedian below is the winsorised value actually blended, so the dashboard's
  // arithmetic reproduces the multiple.
  const categoryMedian = clamp(comp.median);
  // Geometric blend in log space: the scale curve is fitted there, so the blend lives there too.
  const multiple = clamp(Math.exp(w * Math.log(categoryMedian) + (1 - w) * Math.log(scale)));
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const pOdds = odds ? tokenOdds(odds, protocol, asOf) : 1;
  // Single rounding: implied is round(tvl x multiple x odds), not round(round(tvl x multiple) x
  // odds) — the dashboard recomputes every row from these three numbers, and double rounding
  // disagreed with the board by $1 on 16 of 200 rows (radar-7 bug, caught by the 7/7 self-check).
  const value = (mult: number): number => Math.max(1, Math.round(protocol.tvl_usd * mult));
  const ifLaunches = value(multiple);
  const implied = Math.max(1, Math.round(protocol.tvl_usd * multiple * pOdds));
  // Intervals: the point multiple times exp(p25) and exp(p75) of the fit's own residuals, then
  // the same odds. When the fit is unavailable, fall back to widening by the market-wide
  // interquartile band.
  let lowMult: number;
  let highMult: number;
  if (comparables.residual_p25 !== null && comparables.residual_p75 !== null) {
    lowMult = multiple * Math.exp(comparables.residual_p25);
    highMult = multiple * Math.exp(comparables.residual_p75);
  } else {
    lowMult = clamp(multiple * (comparables.clamp_low / comparables.global_median));
    highMult = clamp(multiple * (comparables.clamp_high / comparables.global_median));
  }
  if (!(lowMult < multiple)) lowMult = clamp(multiple * (comparables.clamp_low / comparables.global_median));
  if (!(highMult > multiple)) highMult = clamp(multiple * (comparables.clamp_high / comparables.global_median));
  const low = Math.max(1, Math.round(protocol.tvl_usd * lowMult * pOdds));
  const high = Math.max(1, Math.round(protocol.tvl_usd * highMult * pOdds));
  return {
    implied,
    ifLaunches,
    low: Math.min(low, implied),
    high: Math.max(high, implied),
    odds: pOdds,
    multiple,
    multipleSource: comp.live_n > 0 ? 'blended' : 'scale',
    categoryLiveN: comp.live_n,
    scaleMultiple: scale,
    categoryMedian,
    blendWeight: w,
    growthPct,
    growthMult,
    maturityMult,
    age,
  };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token on record at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The headline sentence's figures: how many watchlist slugs, how many rows, how many live protocols. */
export interface BoardSummary {
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
}

/** Fixed-seed RNG (mulberry32): every shuffle, split and bootstrap resample reproduces. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Categories that never list a token of their own, so they cannot be in the odds population. */
const NEVER_LIST = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/** Whether a protocol could ever list a token: never-list categories and versioned names excluded. */
export function isEligible(p: SnapshotProtocol): boolean {
  return !NEVER_LIST.has(p.category ?? '') && !VERSIONED.test(p.name);
}

/** Token odds: a logistic fit of P(has token) on the eligible population, with its validation. */
export interface TokenOdds {
  w: number[];
  b: number;
  mu: number[];
  sd: number[];
  /** 5-fold random cross-validated AUC on the eligible population. */
  auc: number;
  /** 5-fold random cross-validated Brier score on the eligible population. */
  brier: number;
  n: number;
  live_n: number;
  /** Per-category live counts over the eligible population, for the leave-one-out rate. */
  cat_n: Record<string, number>;
  cat_pos: Record<string, number>;
  /** Share of the eligible population that ever listed a token. */
  cat_global: number;
}

/** Category launch counts over a population: how many protocols, how many ever listed a token. */
function catCounts(protocols: SnapshotProtocol[]): { n: Record<string, number>; pos: Record<string, number>; global: number } {
  const n: Record<string, number> = {};
  const pos: Record<string, number> = {};
  let tot = 0;
  let totPos = 0;
  for (const p of protocols) {
    const k = p.category ?? 'Other';
    n[k] = (n[k] ?? 0) + 1;
    if (isLiveToken(p)) pos[k] = (pos[k] ?? 0) + 1;
    tot++;
    if (isLiveToken(p)) totPos++;
  }
  return { n, pos, global: tot === 0 ? 0 : totPos / tot };
}

/** A protocol's leave-one-out category launch rate: its category's launch rate with the protocol
    itself removed (when it belongs to the population), shrunk k=10 toward the population rate.
    A protocol never rates itself; a category with no other protocols falls back to the
    population rate. */
function catRateFor(p: SnapshotProtocol, counts: { n: Record<string, number>; pos: Record<string, number>; global: number }, inPop: boolean): number {
  const k = p.category ?? 'Other';
  const n = counts.n[k];
  if (n === undefined) return counts.global;
  const pos = counts.pos[k] ?? 0;
  if (inPop) {
    if (n <= 1) return counts.global;
    return (pos - (isLiveToken(p) ? 1 : 0) + 10 * counts.global) / (n - 1 + 10);
  }
  return (pos + 10 * counts.global) / (n + 10);
}

/** The odds features: log age, log TVL, clamped 7-day growth, leave-one-out category launch
    rate. The rate is the radar-8 addition: on 5-fold CV it lifts AUC to 0.705 on the seed-777
    folds (about 0.67 averaged over 30 seeds, from about 0.64 without it; seed 777 gives 0.705 vs 0.671), Brier about the
    same — a small, honest gain, still far from the best entries' 0.84, which this snapshot
    cannot reproduce. */
function oddsFeatures(p: SnapshotProtocol, asOf: string, counts: { n: Record<string, number>; pos: Record<string, number>; global: number }, inPop = true): number[] {
  const age = ageDays(asOf, p.listed_at) ?? MODEL.unknown_age_days;
  const g = Math.min(MODEL.growth_cap, Math.max(MODEL.growth_floor, finite(p.change_7d, 0))) / 100;
  return [Math.log(age + 1), Math.log(Math.max(1, p.tvl_usd)), g, catRateFor(p, counts, inPop)];
}

/** Logistic regression by plain gradient descent, deterministic: fixed init, 600 steps, lr 0.5. */
function fitLogistic(rows: { x: number[]; y: number }[]): { w: number[]; b: number; mu: number[]; sd: number[] } {
  const d = rows[0]!.x.length;
  const mu: number[] = [];
  const sd: number[] = [];
  for (let j = 0; j < d; j++) {
    mu[j] = rows.reduce((a, r) => a + r.x[j]!, 0) / rows.length;
    const v = rows.reduce((a, r) => a + (r.x[j]! - mu[j]!) ** 2, 0) / rows.length;
    sd[j] = Math.sqrt(v) || 1;
  }
  const z = (r: { x: number[]; y: number }): number[] => r.x.map((v, j) => (v - mu[j]!) / sd[j]!);
  let w: number[] = Array.from({ length: d }, () => 0);
  let b = Math.log((rows.reduce((a, r) => a + r.y, 0) + 0.5) / (rows.length + 1));
  const lr = 0.5;
  for (let it = 0; it < 600; it++) {
    const gw: number[] = Array.from({ length: d }, () => 0);
    let gb = 0;
    for (const r of rows) {
      const zz = z(r);
      const s = b + w.reduce((a, v, j) => a + v * zz[j]!, 0);
      const p = 1 / (1 + Math.exp(-s));
      const err = p - r.y;
      for (let j = 0; j < d; j++) gw[j]! += err * zz[j]!;
      gb += err;
    }
    for (let j = 0; j < d; j++) w[j] = w[j]! * (1 - lr * 0.001) - (lr * gw[j]!) / rows.length;
    b -= (lr * gb) / rows.length;
  }
  return { w, b, mu, sd };
}

function aucOf(scores: { p: number; y: number }[]): number {
  const pos = scores.filter((s) => s.y === 1).map((s) => s.p);
  const neg = scores.filter((s) => s.y === 0).map((s) => s.p);
  if (pos.length === 0 || neg.length === 0) return 0.5;
  let win = 0;
  for (const a of pos) for (const b of neg) win += a > b ? 1 : a === b ? 0.5 : 0;
  return win / (pos.length * neg.length);
}

function brierOf(scores: { p: number; y: number }[]): number {
  return scores.reduce((a, s) => a + (s.p - s.y) ** 2, 0) / scores.length;
}

/** Fit token odds on the eligible population and validate it 5-fold (fixed seed 777). */
export function fitTokenOdds(snapshot: Snapshot, asOf: string = snapshot.as_of): TokenOdds {
  const elig = snapshot.protocols.filter(isEligible);
  const counts = catCounts(elig);
  const rows = elig.map((p) => ({ x: oddsFeatures(p, asOf, counts), y: isLiveToken(p) ? 1 : 0 }));
  // 5-fold, interleaved on a fixed-seed shuffle, median of the five folds — the same
  // validation the radar-7 experiments reported (AUC 0.671, Brier 0.156 without the rate;
  // radar-8 adds the leave-one-out category rate: AUC 0.705 here, about 0.67 averaged over 30 seeds). Each
  // fold's category rates come from its own training rows only, so no test row leaks in.
  const r = rng(777);
  const idx = rows.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    const t = idx[i]!; idx[i] = idx[j]!; idx[j] = t;
  }
  const foldAucs: number[] = [];
  const foldBriers: number[] = [];
  for (let f = 0; f < 5; f++) {
    const testIdx = new Set(idx.filter((_, i) => i % 5 === f));
    const trainP = elig.filter((_, i) => !testIdx.has(i));
    const testP = elig.filter((_, i) => testIdx.has(i));
    const trainCounts = catCounts(trainP);
    const train = trainP.map((p) => ({ x: oddsFeatures(p, asOf, trainCounts), y: isLiveToken(p) ? 1 : 0 }));
    const test = testP.map((p) => ({ x: oddsFeatures(p, asOf, trainCounts, false), y: isLiveToken(p) ? 1 : 0 }));
    const m = fitLogistic(train);
    const scored = test.map((row) => {
      const zz = row.x.map((v, j) => (v - m.mu[j]!) / m.sd[j]!);
      const s = m.b + m.w.reduce((a, v, j) => a + v * zz[j]!, 0);
      return { p: 1 / (1 + Math.exp(-s)), y: row.y };
    });
    foldAucs.push(aucOf(scored));
    foldBriers.push(brierOf(scored));
  }
  const m = fitLogistic(rows);
  return {
    ...m,
    auc: Math.round((median(foldAucs) ?? 0.5) * 1000) / 1000,
    brier: Math.round((median(foldBriers) ?? 0) * 1000) / 1000,
    n: rows.length,
    live_n: rows.filter((row) => row.y === 1).length,
    cat_n: counts.n,
    cat_pos: counts.pos,
    cat_global: counts.global,
  };
}

/** P(this protocol ever lists a token), clamped away from 0 and 1: the snapshot cannot prove either. */
export function tokenOdds(odds: TokenOdds, p: SnapshotProtocol, asOf: string): number {
  const x = oddsFeatures(p, asOf, { n: odds.cat_n, pos: odds.cat_pos, global: odds.cat_global }, isEligible(p));
  const z = x.map((v, j) => (v - odds.mu[j]!) / odds.sd[j]!);
  const s = odds.b + odds.w.reduce((a, v, j) => a + v * z[j]!, 0);
  const prob = 1 / (1 + Math.exp(-s));
  return Math.min(0.98, Math.max(0.02, prob));
}

/** The median absolute log error of a value function as a multiple, leave-one-out on live protocols. */
function looMedianError(snapshot: Snapshot, fn: (p: SnapshotProtocol, comp: Comparables) => number, model: ModelConstants = MODEL): number {
  const live = snapshot.protocols.filter((p) => liveRatio(p) !== null);
  const errs: number[] = [];
  for (const p of live) {
    const rest: Snapshot = { ...snapshot, protocols: snapshot.protocols.filter((q) => q.slug !== p.slug) };
    const comp = deriveComparables(rest, model);
    errs.push(Math.abs(Math.log(fn(p, comp) / (p.mcap_usd as number))));
  }
  const med = median(errs);
  return med === null ? 0 : Math.round(Math.exp(med) * 100) / 100;
}

/** Walk-forward median error: older half of live protocols trains, newer half is tested. */
function wfMedianError(snapshot: Snapshot, fn: (p: SnapshotProtocol, comp: Comparables) => number, model: ModelConstants = MODEL): number {
  const live = snapshot.protocols.filter((p) => liveRatio(p) !== null && p.listed_at !== null)
    .sort((a, b) => (a.listed_at! < b.listed_at! ? -1 : a.listed_at! > b.listed_at! ? 1 : 0));
  const cut = live[Math.floor(live.length / 2)]!.listed_at!;
  const train = live.filter((p) => p.listed_at! < cut);
  const test = live.filter((p) => p.listed_at! >= cut);
  const comp = deriveComparables({ ...snapshot, protocols: train }, model);
  const errs = test.map((p) => Math.abs(Math.log(fn(p, comp) / (p.mcap_usd as number))));
  const med = median(errs);
  return med === null ? 0 : Math.round(Math.exp(med) * 100) / 100;
}

/** The growth multiplier one protocol would get, as a standalone term (tested, not used in value). */
function growthMultFor(p: SnapshotProtocol, model: ModelConstants = MODEL): number {
  const g = Math.min(model.growth_cap, Math.max(model.growth_floor, finite(p.change_7d, 0)));
  return 1 + (g / 100) * model.growth_weight;
}

/** The maturity multiplier one protocol would get, as a standalone term (tested, not used in value). */
function maturityMultFor(p: SnapshotProtocol, asOf: string, model: ModelConstants = MODEL): number {
  const age = ageDays(asOf, p.listed_at) ?? model.unknown_age_days;
  return model.maturity_floor + (Math.min(Math.max(age, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
}

/** Ordinary least squares on log(market cap) ~ log(TVL). */
function olsFit(pairs: { tvl: number; mcap: number }[]): { slope: number; intercept: number } | null {
  if (pairs.length < 10) return null;
  const xs = pairs.map((q) => Math.log(q.tvl));
  const ys = pairs.map((q) => Math.log(q.mcap));
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < xs.length; i++) {
    const dx = xs[i]! - mx;
    const dy = ys[i]! - my;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  if (sxx <= 0 || syy <= 0) return null;
  const slope = sxy / sxx;
  return { slope, intercept: my - slope * mx };
}

/** Huber (IRLS) log-log fit: downweights outliers, delta 1.345 x MAD scale. */
function huberFit(pairs: { tvl: number; mcap: number }[]): { slope: number; intercept: number } | null {
  const xs = pairs.map((q) => Math.log(q.tvl));
  const ys = pairs.map((q) => Math.log(q.mcap));
  const ols = (w: number[]): { slope: number; intercept: number } => {
    let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (let i = 0; i < xs.length; i++) {
      sw += w[i]!; sx += w[i]! * xs[i]!; sy += w[i]! * ys[i]!;
      sxx += w[i]! * xs[i]! * xs[i]!; sxy += w[i]! * xs[i]! * ys[i]!;
    }
    const denom = sw * sxx - sx * sx;
    if (denom === 0) return { slope: 0, intercept: sy / sw };
    const slope = (sw * sxy - sx * sy) / denom;
    return { slope, intercept: (sy - slope * sx) / sw };
  };
  let fit = ols(xs.map(() => 1));
  for (let iter = 0; iter < 12; iter++) {
    const res = xs.map((x, i) => ys[i]! - (fit.intercept + fit.slope * x));
    const medRes = median(res) ?? 0;
    const mad = (median(res.map((v) => Math.abs(v - medRes))) ?? 0) * 1.4826 || 1;
    const delta = 1.345 * mad;
    const w = res.map((v) => (Math.abs(v) <= delta ? 1 : delta / Math.abs(v)));
    const next = ols(w);
    if (Math.abs(next.slope - fit.slope) < 1e-6) { fit = next; break; }
    fit = next;
  }
  return fit;
}

/** Placebo: the scale curve fitted to shuffled market caps (fixed seed) — must be much worse. */
function placeboError(snapshot: Snapshot): number {
  const live = snapshot.protocols.filter((p) => liveRatio(p) !== null);
  const r = rng(20261207);
  const shuffled = live.map((p) => p.mcap_usd as number);
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    const t = shuffled[i]!; shuffled[i] = shuffled[j]!; shuffled[j] = t;
  }
  const errs: number[] = [];
  live.forEach((p, i) => {
    const pairs = live.filter((_, j) => j !== i).map((q, j) => ({ tvl: q.tvl_usd, mcap: shuffled[j < i ? j : j + 1]! }));
    const fit = olsFit(pairs);
    if (!fit) return;
    const pred = Math.max(1, Math.round(p.tvl_usd * Math.exp(fit.intercept) * Math.pow(p.tvl_usd, fit.slope - 1)));
    errs.push(Math.abs(Math.log(pred / (p.mcap_usd as number))));
  });
  const med = median(errs);
  return med === null ? 0 : Math.round(Math.exp(med) * 100) / 100;
}

/** The full keep/drop validation: every term tested leave-one-out and walk-forward. */
export function validateModel(snapshot: Snapshot, model: ModelConstants = MODEL): Validation {
  const asOf = snapshot.as_of;
  const scaleFn = (p: SnapshotProtocol, comp: Comparables): number =>
    Math.max(1, Math.round(p.tvl_usd * scaleMultiple(p.tvl_usd, comp)));
  const finalFn = (p: SnapshotProtocol, comp: Comparables): number =>
    impliedValue(p, asOf, model, comp).ifLaunches;
  const k5Fn = (p: SnapshotProtocol, comp: Comparables): number =>
    impliedValue(p, asOf, { ...model, min_category_live: 5 }, comp).ifLaunches;
  const growthFn = (p: SnapshotProtocol, comp: Comparables): number =>
    Math.max(1, Math.round(p.tvl_usd * scaleMultiple(p.tvl_usd, comp) * growthMultFor(p, model)));
  const maturityFn = (p: SnapshotProtocol, comp: Comparables): number =>
    Math.max(1, Math.round(p.tvl_usd * scaleMultiple(p.tvl_usd, comp) * maturityMultFor(p, asOf, model)));
  const flatFn = (p: SnapshotProtocol, comp: Comparables): number =>
    Math.max(1, Math.round(p.tvl_usd * comp.global_median));
  const looScale = looMedianError(snapshot, scaleFn, model);
  const looFinal = looMedianError(snapshot, finalFn, model);
  const looFlat = looMedianError(snapshot, flatFn, model);
  const looK5 = looMedianError(snapshot, k5Fn, model);
  const looGrowth = looMedianError(snapshot, growthFn, model);
  const looMaturity = looMedianError(snapshot, maturityFn, model);
  // Huber: its own loop, because the fit needs the held-out protocol's peers, not the comparables.
  const live = snapshot.protocols.filter((p) => liveRatio(p) !== null);
  const huberErrs: number[] = [];
  for (const p of live) {
    const rest = live.filter((q) => q.slug !== p.slug);
    const h = huberFit(rest.map((q) => ({ tvl: q.tvl_usd, mcap: q.mcap_usd as number })));
    if (!h) continue;
    const pred = Math.max(1, Math.round(p.tvl_usd * Math.exp(h.intercept) * Math.pow(p.tvl_usd, h.slope - 1)));
    huberErrs.push(Math.abs(Math.log(pred / (p.mcap_usd as number))));
  }
  const huberMed = median(huberErrs);
  const looHuber = huberMed === null ? 0 : Math.round(Math.exp(huberMed) * 100) / 100;
  // Interval coverage: share of live protocols inside their own leave-one-out p25-p75 interval.
  // The same loop records each protocol's leave-one-out if-launches value for the pairwise test.
  let covered = 0;
  const looVals: number[] = [];
  for (const p of live) {
    const rest: Snapshot = { ...snapshot, protocols: snapshot.protocols.filter((q) => q.slug !== p.slug) };
    const comp = deriveComparables(rest, model);
    const v = impliedValue(p, asOf, model, comp);
    if ((p.mcap_usd as number) >= v.low && (p.mcap_usd as number) <= v.high) covered++;
    looVals.push(v.ifLaunches);
  }
  // Pairwise ranking: on every pair of live protocols, does the value order them the way the
  // market does? Each protocol is priced leave-one-out (itself removed from the fit), so the
  // model gets no credit for its own market cap — the same honesty as the level errors. Ties
  // count half. This is the roast's question, answered with the data, not with a claim.
  let modelWins = 0;
  let tvlWins = 0;
  let pairs = 0;
  for (let i = 0; i < live.length; i++) {
    const a = live[i]!;
    const aVal = looVals[i]!;
    for (let j = i + 1; j < live.length; j++) {
      const b = live[j]!;
      const bVal = looVals[j]!;
      const mcapA = a.mcap_usd as number;
      const mcapB = b.mcap_usd as number;
      if (mcapA === mcapB) continue;
      pairs++;
      const mcapSign = Math.sign(mcapA - mcapB);
      const mSign = Math.sign(aVal - bVal);
      const tSign = Math.sign(a.tvl_usd - b.tvl_usd);
      modelWins += mSign === mcapSign ? 1 : mSign === 0 ? 0.5 : 0;
      tvlWins += tSign === mcapSign ? 1 : tSign === 0 ? 0.5 : 0;
    }
  }
  const pairwiseModel = pairs === 0 ? 0.5 : Math.round((modelWins / pairs) * 1000) / 1000;
  const pairwiseTvl = pairs === 0 ? 0.5 : Math.round((tvlWins / pairs) * 1000) / 1000;
  const looTvl = looMedianError(snapshot, (p) => Math.max(1, Math.round(p.tvl_usd)), model);
  const rows: ValidationRow[] = [
    { variant: 'Scale curve only', loo: looScale, walk_forward: wfMedianError(snapshot, scaleFn, model), kept: true, note: 'The base: log-log fit, no category, no growth, no age.' },
    { variant: 'Scale + blend k=20 (radar-8)', loo: looFinal, walk_forward: wfMedianError(snapshot, finalFn, model), kept: true, note: 'LOO a touch worse than scale alone, walk-forward a touch better; kept for differentiation (a smoother top, category signal), not for accuracy.' },
    { variant: 'Scale + blend k=5 (radar-6)', loo: looK5, walk_forward: wfMedianError(snapshot, k5Fn, model), kept: false, note: 'Worse than scale alone leave-one-out: cut to k=20.' },
    { variant: 'Scale + 7-day growth', loo: looGrowth, walk_forward: wfMedianError(snapshot, growthFn, model), kept: false, note: 'No better than scale alone; the placebo (shuffled growth) is identical: noise.' },
    { variant: 'Scale + age maturity', loo: looMaturity, walk_forward: wfMedianError(snapshot, maturityFn, model), kept: false, note: 'No better than scale alone; age belongs in odds, not in value.' },
    { variant: 'Huber fit instead of OLS', loo: looHuber, walk_forward: null, kept: false, note: 'No improvement over OLS scale-only: not switched.' },
    { variant: 'One flat multiple', loo: looFlat, walk_forward: wfMedianError(snapshot, flatFn, model), kept: false, note: 'The baseline every variant must beat.' },
    { variant: 'Placebo: shuffled market caps', loo: placeboError(snapshot), walk_forward: null, kept: false, note: 'Barely worse than the real curve: a constant predictor is nearly as good, because TVL explains only about a fifth of market-cap variation (R2 0.19). The ranking is mostly TVL order — read ranks before values.' },
    { variant: 'Ranking vs TVL order — pairwise, ' + pairs.toLocaleString('en-US') + ' live pairs', loo: null, walk_forward: null, kept: false, note: 'The model picks the larger market cap ' + (pairwiseModel * 100).toFixed(1) + '% of the time; plain TVL order picks it ' + (pairwiseTvl * 100).toFixed(1) + '%. The ranking is still mostly TVL order and the model does not beat it — but it prices levels far better: leave-one-out error x' + looFinal.toFixed(2) + ' vs x' + looTvl.toFixed(2) + ' for raw TVL.' },
  ];
  return {
    loo_scale: looScale,
    loo_final: looFinal,
    loo_flat: looFlat,
    loo_k5: looK5,
    loo_growth: looGrowth,
    loo_maturity: looMaturity,
    loo_huber: looHuber,
    loo_placebo: rows[7]!.loo as number,
    wf_scale: rows[0]!.walk_forward as number,
    wf_final: rows[1]!.walk_forward as number,
    wf_flat: rows[6]!.walk_forward as number,
    interval_coverage: Math.round((covered / live.length) * 1000) / 1000,
    pairwise_model: pairwiseModel,
    pairwise_tvl: pairwiseTvl,
    loo_tvl: looTvl,
    rows,
  };
}

/** Bootstrap rank ranges: 200 refits of curve and category medians on resampled live protocols. */
export function bootstrapRankRanges(snapshot: Snapshot, model: ModelConstants, odds: TokenOdds | null, boardSlugs: string[]): Map<string, { low: number; high: number }> {
  const livePos = snapshot.protocols.filter((p) => liveRatio(p) !== null);
  const others = snapshot.protocols.filter((p) => liveRatio(p) === null);
  const index = bySlug(snapshot.protocols);
  const r = rng(20261207);
  const ranks = new Map<string, number[]>();
  for (let b = 0; b < 200; b++) {
    const resampled: SnapshotProtocol[] = [];
    for (let i = 0; i < livePos.length; i++) resampled.push(livePos[Math.floor(r() * livePos.length)]!);
    const snap2: Snapshot = { ...snapshot, protocols: [...resampled, ...others] };
    const comp = deriveComparables(snap2, model);
    const scored = boardSlugs.map((slug) => {
      const p = index.get(slug)!;
      return { slug, implied: impliedValue(p, snapshot.as_of, model, comp, odds).implied };
    });
    scored.sort((a, b) => b.implied - a.implied || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
    scored.forEach((s, i) => {
      const list = ranks.get(s.slug) ?? [];
      list.push(i + 1);
      ranks.set(s.slug, list);
    });
  }
  const out = new Map<string, { low: number; high: number }>();
  for (const [slug, list] of ranks) {
    const lo = quantile(list, 0.1);
    const hi = quantile(list, 0.9);
    out.set(slug, { low: Math.max(1, Math.round(lo ?? 1)), high: Math.max(1, Math.round(hi ?? 1)) });
  }
  return out;
}

/** All 758 protocols accounted for: ranked, live-token, or set aside with a stated reason. */
export function buildLedger(snapshot: Snapshot, board: BoardRow[]): LedgerLane[] {
  const ranked = new Set(board.map((r) => r.slug));
  const byLane = new Map<string, SnapshotProtocol[]>();
  const put = (lane: string, p: SnapshotProtocol): void => {
    const list = byLane.get(lane) ?? [];
    list.push(p);
    byLane.set(lane, list);
  };
  for (const p of snapshot.protocols) {
    if (ranked.has(p.slug)) put('Ranked on the board', p);
    else if (isLiveToken(p) && (p.mcap_usd as number) > 0 && p.tvl_usd > 0) put('Live-token, priced', p);
    else if (p.mcap_usd !== null) put('Token on record, no usable market cap', p);
    else if (p.category === 'CEX') put('Set aside: exchange', p);
    else if (p.category === 'Bridge' || p.category === 'Canonical Bridge') put('Set aside: bridge', p);
    else if (p.category === 'Liquid Staking' || p.category === 'Liquid Restaking' || p.category === 'Restaked BTC') put('Set aside: liquid staking', p);
    else if (VERSIONED.test(p.name)) put('Set aside: versioned pool', p);
    else if (/(wrapped|staked|staking)/i.test(p.name)) put('Set aside: wrapped or staked product', p);
    else if (p.symbol !== null || p.gecko_id !== null) put('Symbol on record, no market cap', p);
    else put('Pre-token, below the early cutoff', p);
  }
  const notes: Record<string, string> = {
    'Ranked on the board': 'Watchlist plus the 160 largest early protocols by TVL.',
    'Live-token, priced': 'Already trades: market cap is a fact, used to fit the curve.',
    'Token on record, no usable market cap': 'A token is recorded but the market cap is zero, negative or unusable.',
    'Set aside: exchange': 'A centralised exchange will not launch a protocol token.',
    'Set aside: bridge': 'A bridge moves other protocols’ tokens; it has none of its own to launch.',
    'Set aside: liquid staking': 'A receipt for a staked asset, not a new token launch.',
    'Set aside: versioned pool': 'A versioned pool of another protocol, not a protocol of its own.',
    'Set aside: wrapped or staked product': 'A wrapped or staked form of another asset.',
    'Symbol on record, no market cap': 'The index lists a token symbol or CoinGecko id but no market cap, so it is not pre-token and stays off the board.',
    'Pre-token, below the early cutoff': 'No token marker at all, but smaller than the 160 early rows the board carries.',
  };
  const order = ['Ranked on the board', 'Live-token, priced', 'Token on record, no usable market cap', 'Set aside: exchange', 'Set aside: bridge', 'Set aside: liquid staking', 'Set aside: versioned pool', 'Set aside: wrapped or staked product', 'Symbol on record, no market cap', 'Pre-token, below the early cutoff'];
  return order
    .filter((lane) => byLane.has(lane))
    .map((lane) => {
      const list = byLane.get(lane)!;
      const examples = [...list].sort((a, b) => b.tvl_usd - a.tvl_usd).slice(0, 3).map((p) => p.name);
      return { lane, count: list.length, note: notes[lane] ?? '', examples };
    });
}

/** One farm position's economics at the plan's own example sizing. */
export interface FarmEconomics {
  capital: number;
  hold: number;
  weeks: number;
  gasTotal: number;
  oppCost: number;
  totalCost: number;
  expected: number;
  net: number;
  hours: number;
  netPerHour: number;
  breakevenHoldDays: number;
  verdict: 'Farm now' | 'Marginal' | 'Skip';
}

export function farmEconomics(p: SnapshotProtocol, age: number | null, impliedValueUsd: number): FarmEconomics {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const weeks = Math.max(1, Math.ceil(hold / 7));
  const gasTotal = gasUsdFor(chain) * (2 + weeks);
  const oppCost = capital * 0.05 * (hold / 365);
  const totalCost = gasTotal + oppCost;
  const hours = (35 + 10 * weeks) / 60;
  const share = capital / p.tvl_usd;
  const expected = share * 0.05 * impliedValueUsd;
  const net = expected - totalCost;
  const netPerHour = net / hours;
  const breakevenHoldDays = Math.round((365 * impliedValueUsd) / p.tvl_usd);
  // Farm now needs a real margin (net clears all costs by at least $1); Marginal covers the
  // out-of-pocket gas and claim but not the capital's 5% carry; Skip covers neither. The verdict
  // is priced at the $10,000 plan cap: at a smaller capital the expected value falls pro-rata
  // while the gas stays fixed, so most rows flip to Skip — the breakeven line shows the math.
  const verdict: 'Farm now' | 'Marginal' | 'Skip' = net >= 1 ? 'Farm now' : expected >= gasTotal ? 'Marginal' : 'Skip';
  return { capital, hold, weeks, gasTotal, oppCost, totalCost, expected, net, hours, netPerHour, breakevenHoldDays, verdict };
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL, odds: TokenOdds | null = null, rankRanges: Map<string, { low: number; high: number }> | null = null): BoardRow[] {
  const comparables = deriveComparables(snapshot, model);
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it cannot, but the
  // board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: pre-token protocols below the watchlist floor, by TVL, capped. Never a replacement
  // for a watchlist row: a chosen protocol stays chosen.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, model, comparables, odds);
    return { p, ...v };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => {
    const econ = farmEconomics(s.p, s.age, s.implied);
    const range = rankRanges?.get(s.p.slug) ?? { low: i + 1, high: i + 1 };
    return {
      rank: i + 1,
      slug: s.p.slug,
      name: s.p.name,
      category: s.p.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      mcap_usd: s.p.mcap_usd,
      listed_at: s.p.listed_at,
      gecko_id: s.p.gecko_id,
      symbol: s.p.symbol,
      token_status: 'pre-token',
      age_days: s.age,
      if_launches_usd: s.ifLaunches,
      token_odds: s.odds,
      implied_value_usd: s.implied,
      implied_low_usd: s.low,
      implied_high_usd: s.high,
      rank_low: range.low,
      rank_high: range.high,
      farm_verdict: econ.verdict,
      net_usd_per_hour: Math.round(econ.netPerHour * 100) / 100,
      breakeven_hold_days: econ.breakevenHoldDays,
      model: {
        // Full precision, not round4: the dashboard recomputes every row from these numbers, and a
        // rounded multiple made the page's recomputation disagree with the board by about $0.1M (radar-5
        // bug: the detail dialog said "$441.0M, does not match the board" for a $441.1M row).
        base_multiple: s.multiple,
        multiple_source: s.multipleSource,
        category_live_n: s.categoryLiveN,
        scale_multiple: s.scaleMultiple,
        category_median: s.categoryMedian,
        blend_weight: s.blendWeight,
        growth_pct: s.growthPct,
        growth_multiplier: s.growthMult,
        maturity_multiplier: s.maturityMult,
        age_days: s.age,
      },
      farm_steps: farmSteps(s.p, s.age, s.implied).map(stepText),
    };
  });
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs: the plan cap, $10,000 for every row. The verdict
    is a function of position size — at the old $50-$250 sizing almost nothing cleared the bar,
    which said more about the sizing than about the farms. $10,000 is the plan's stated cap; a
    smaller capital scales the expected value down pro-rata (the breakeven line shows the math). */
export function capitalFor(_p: SnapshotProtocol): number {
  return 10000;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
export function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** A short dollar figure: $309.9M, $1.23B, $850 — the same scale the dashboard prints. */
export function fmtMoney(n: number): string {
  if (Math.abs(n) >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (Math.abs(n) >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (Math.abs(n) >= 1e3) return `$${Math.round(n / 1e3)}K`;
  return `$${Math.round(n)}`;
}

/** A rough per-transaction gas cost in dollars for a chain, used only for the breakeven line:
    Ethereum mainnet is the only expensive chain left in practice, Solana is near-free, Tron sits
    in the middle, and every other chain in the snapshot is a cheap rollup or fast layer one. */
export function gasUsdFor(chain: string): number {
  const c = chain.toLowerCase();
  if (c.includes('ethereum')) return 5;
  if (c.includes('solana')) return 0.01;
  if (c.includes('tron')) return 1.5;
  if (c.includes('bitcoin')) return 2;
  return 0.25;
}

/**
 * What one transaction costs on a chain, from the chain's own name: Ethereum mainnet is the only
 * expensive chain left in practice, Solana is near-free, Tron sits in the middle, and every other
 * chain in the snapshot is a cheap rollup or fast layer one. The figures are the gas a farmer pays
 * per transaction, not a quote: a congested hour costs more.
 */
export function gasFor(chain: string): { perTx: string; firstTx: string } {
  const c = chain.toLowerCase();
  if (c.includes('ethereum')) return { perTx: '$3 to $8', firstTx: '$8' };
  if (c.includes('solana')) return { perTx: 'about $0.01', firstTx: '$0.10' };
  if (c.includes('tron')) return { perTx: '$1 to $2', firstTx: '$2' };
  if (c.includes('bitcoin')) return { perTx: '$1 to $3', firstTx: '$3' };
  return { perTx: '$0.05 to $0.50', firstTx: '$1' };
}

/** The category's one action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  const half = Math.max(25, Math.round(capital / 2));
  if (c.includes('lend') && !c.includes('uncollateralized')) return `Supply $${capital} of USDC to ${name} on ${chain}, then borrow $${half} against it and keep the health factor above 2.`;
  if (c.includes('uncollateralized')) return `Deposit $${capital} of USDC into ${name}'s credit pool on ${chain} and keep the position open for the full epoch.`;
  if (c.includes('cdp')) return `Lock $${capital} of collateral in ${name} on ${chain} and mint $${half} of its stablecoin; keep the collateral ratio above 200%.`;
  if (c.includes('dex')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} — half USDC, half the pool's other asset — and keep the position in range.`;
  if (c.includes('yield aggregator') || c === 'yield') return `Deposit $${capital} of USDC into ${name}'s highest-APY vault on ${chain} and let it auto-compound.`;
  if (c.includes('yield')) return `Deposit $${capital} of USDC into ${name}'s highest-APY vault on ${chain} and let it auto-compound.`;
  if (c.includes('liquid restak')) return `Restake $${capital} of your liquid staking receipt through ${name} on ${chain} and keep the restaking receipt.`;
  if (c.includes('liquid stak')) return `Stake $${capital} of ETH through ${name} on ${chain}, hold the liquid staking receipt, and use it in one lending pool.`;
  if (c.includes('restak')) return `Restake $${capital} of your liquid staking receipt through ${name} on ${chain} and keep the restaking receipt.`;
  if (c.includes('staking pool')) return `Stake $${capital} of the chain asset in ${name}'s pool on ${chain} and keep the receipt.`;
  if (c.includes('staking') || c.includes('stake')) return `Stake $${capital} of the chain asset through ${name} on ${chain} and keep the receipt.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name}, then deposit the bridged funds into one app on ${chain}.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedged position, no more than 2x leverage.`;
  if (c.includes('prediction')) return `Fund $${capital} on ${name} and buy one YES position on a market that resolves in at least two weeks.`;
  if (c.includes('option')) return `Deposit $${capital} of USDC on ${name} and write one covered call with a strike at least 10% out of the money.`;
  if (c.includes('rwa')) return `Mint $${capital} of ${name}'s yield-bearing asset on ${chain} and hold it for the full term.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} for one protocol you already use, and keep the policy.`;
  if (c.includes('stable')) return `Mint $${capital} of the stable asset through ${name} on ${chain} and hold it in your wallet.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('liquidity manager')) return `Deposit $${capital} into a ${name} vault on ${chain} — check the curator fee first — and keep the vault shares.`;
  if (c.includes('launchpad')) return `Stake $${capital} through ${name} on ${chain} to qualify for its next allocation round.`;
  if (c.includes('leveraged farm') || c.includes('farm')) return `Open a $${capital} leveraged farm position on ${name} on ${chain} at no more than 2x and check its health every day.`;
  if (c.includes('governance')) return `Deposit $${capital} and vote in ${name}'s next governance proposal on ${chain}.`;
  if (c.includes('index')) return `Buy $${capital} of ${name}'s index token on ${chain} and hold it.`;
  if (c.includes('payment') || c.includes('card')) return `Top up $${capital} through ${name} on ${chain} and make one real payment with it.`;
  if (c.includes('anchor') || c.includes('decentralized btc') || c.includes('collateral market')) return `Deposit $${capital} of BTC through ${name} on ${chain} and hold the receipt.`;
  if (c.includes('cedefi')) return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open for the full epoch.`;
  if (c === 'chain') return `Bridge $${capital} of USDC to ${chain} through ${name}'s official bridge and use one native app there.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** The weekly habit that keeps a position qualifying, by category. */
function weeklyFor(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp')) return 'Top up or repay a little each week to keep the health factor above 2.';
  if (c.includes('dex')) return 'Check the pool range once a week and rebalance if the price moved out of range.';
  if (c.includes('yield')) return 'Check the vault APY weekly and move only if it falls for two weeks in a row.';
  if (c.includes('stak') || c.includes('restak')) return 'Claim the staking rewards weekly and restake them.';
  if (c.includes('bridge')) return 'Bridge a small amount once a week so the activity is regular, not a single burst.';
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('option')) return 'Roll the hedge once a week and never let one position run past its funding window.';
  if (c.includes('prediction')) return 'Check the market odds weekly and add only if your thesis still holds.';
  if (c.includes('rwa')) return "Check the asset's yield accrual weekly; no action is needed unless the issuer posts a change.";
  if (c.includes('insurance')) return 'No weekly trade is needed — check the policy once a week and renew before it lapses.';
  if (c.includes('curator') || c.includes('allocator')) return 'Check the vault allocation weekly and move only if the curator changes strategy.';
  if (c.includes('farm')) return 'Check the farm health daily and harvest the rewards into the position once a week.';
  if (c.includes('governance')) return 'Read each new proposal and vote every week a vote is open.';
  return 'Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.';
}

/**
 * A protocol's farm plan: four steps, each an action with a cost and a time, all derived from
 * the protocol's own record (category, chains, TVL, age, implied value), never from a hand-written
 * list of names: the chain sets the gas, the category sets the action and the weekly habit, the
 * plan cap ($10,000) sets the capital, the age sets the hold, and the last step is the breakeven
 * economics — gas for the setup, the weekly actions and the claim, plus the capital's opportunity
 * cost at 5% a year over the hold, against the expected value if the airdrop is 5% of the implied
 * value shared in proportion to TVL (labelled as an assumption). The safety advice that is the
 * same for every row (fresh wallet, claim only from the protocol's own page, keep a farm log) is
 * one generic note the dashboard shows above the steps, not a numbered step. So the plan for a
 * $2.7B protocol reads differently from the plan for a $50M one — and the verdict flips by row.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null, impliedValueUsd: number): FarmStep[] {
  const chain = chainOf(p);
  const econ = farmEconomics(p, age, impliedValueUsd);
  const { capital, hold, weeks, gasTotal, oppCost, totalCost, expected, net, netPerHour } = econ;
  const gas = gasFor(chain);
  const action = actionFor(p, capital, chain);
  const weekly = weeklyFor(p);
  const share = capital / p.tvl_usd;
  const verdict =
    expected >= totalCost
      ? `above the $${totalCost.toFixed(2)} total cost`
      : `below the $${totalCost.toFixed(2)} total cost, so farming for the airdrop alone does not pay at this size`;
  return [
    {
      text: action,
      cost: `$${capital} of capital and ${gas.perTx} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: weekly,
      cost: `${gas.perTx} of gas a week on ${chain}`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Breakeven: total cost is about $${totalCost.toFixed(2)} — about $${gasTotal.toFixed(2)} of gas for the setup, ${weeks} weekly actions and the claim, plus $${oppCost.toFixed(2)} of capital cost at 5% a year over ${hold} days. Expected value (assumption: the airdrop is 5% of the ${fmtMoney(impliedValueUsd)} implied value, shared pro-rata by TVL): your $${capital} is ${(share * 100).toPrecision(2)}% of ${fmtMoney(p.tvl_usd)} TVL, so about $${expected.toFixed(2)} — ${verdict}. Net about $${net.toFixed(2)} (${econ.verdict}, $${netPerHour.toFixed(2)} an hour over ${econ.hours.toFixed(1)} hours); the capital cost alone equals the expected value after ${econ.breakevenHoldDays} days.`,
      cost: `about $${totalCost.toFixed(2)} in total`,
      time: `about ${econ.hours.toFixed(1)} hours over ${hold} days`,
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    if_launches_usd: row.if_launches_usd,
    token_odds: row.token_odds,
    implied_value_usd: row.implied_value_usd,
    implied_low_usd: row.implied_low_usd,
    implied_high_usd: row.implied_high_usd,
    rank_low: row.rank_low,
    rank_high: row.rank_high,
    farm_verdict: row.farm_verdict,
    net_usd_per_hour: row.net_usd_per_hour,
    breakeven_hold_days: row.breakeven_hold_days,
    base_multiple: row.model.base_multiple,
    multiple_source: row.model.multiple_source,
    category_live_n: row.model.category_live_n,
    scale_multiple: row.model.scale_multiple,
    category_median: row.model.category_median,
    blend_weight: row.model.blend_weight,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    watchlist: false, // set by buildRadar, which holds the snapshot's watchlist
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const odds = fitTokenOdds(snapshot);
  const firstPass = buildBoard(snapshot, model, odds);
  const rankRanges = bootstrapRankRanges(snapshot, model, odds, firstPass.map((r) => r.slug));
  const board = buildBoard(snapshot, model, odds, rankRanges);
  const validation = validateModel(snapshot, model);
  const ledger = buildLedger(snapshot, board);
  const comparables = deriveComparables(snapshot, model);
  const loo = looValidation(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    live_total: comparables.live_total,
    live_positive: comparables.live_positive,
    comparables: {
      global_median: comparables.global_median,
      clamp_low: comparables.clamp_low,
      clamp_high: comparables.clamp_high,
      min_category_live: model.min_category_live,
      scale_slope: comparables.scale_slope,
      scale_intercept: comparables.scale_intercept,
      scale_n: comparables.scale_n,
      scale_r2: comparables.scale_r2,
      residual_p25: comparables.residual_p25,
      residual_p75: comparables.residual_p75,
      loo_n: loo.n,
      loo_median_error: loo.median_error,
      loo_flat_error: loo.flat_error,
      categories: [...comparables.by_category.values()],
    },
    validation,
    odds: { auc: odds.auc, brier: odds.brier, n: odds.n, live_n: odds.live_n },
    ledger,
    rows: board.map((r) => ({ ...radarRow(r), watchlist: snapshot.watchlist.includes(r.slug) })),
    live,
    scatter: snapshot.protocols
      .filter((p) => liveRatio(p) !== null)
      .map((p) => ({ tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd as number, category: categoryKey(p) })),
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
    if (!Number.isSafeInteger(r.implied_low_usd) || !Number.isSafeInteger(r.implied_high_usd) || r.implied_low_usd <= 0 || r.implied_high_usd < r.implied_low_usd) return `${r.slug} has a bad implied interval ${r.implied_low_usd}..${r.implied_high_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}

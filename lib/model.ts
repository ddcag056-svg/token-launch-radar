// The token radar's model, version radar-6: one snapshot of the protocol universe in, one ranked board out.
// radar-6 fixes radar-4's main flaw — the ranking was nearly a TVL ranking, because the top rows all
// fell back to one flat global median. The multiple is now scale-aware and blended, in three parts:
//
//   1. Scale. The live-token protocols show that market cap grows slower than TVL: a log-log fit of
//      log(market cap) on log(TVL), computed from this snapshot's own live-token protocols at run time
//      (never a hardcoded slope), has a slope clearly below 1, so a flat multiple overvalues big
//      protocols. The scale multiple for a protocol of TVL T is exp(intercept) x T^(slope - 1).
//   2. Category blend, in log space. Each category's own median market-cap/TVL is blended with the
//      scale multiple, weight w = n / (n + 5) where n is the category's live-token count — no cliff
//      between 4 and 5 samples. The blend is geometric, exp(w x ln(category) + (1 - w) x ln(scale)):
//      the scale curve is fitted in log space, so the blend lives there too, and one thin-category
//      observation can lift the multiple by at most (category/scale)^w — bounded. Before blending,
//      the category median is winsorised into the live market's interquartile band: a single
//      thin-category observation (Risk Curators has exactly one live protocol, at 2.975x) must not
//      set the price for every row in that category. The blended multiple is clamped into the same
//      band again after blending. Categories with fewer than 3 live protocols are labelled
//      low evidence in the dashboard; the weight is unchanged, so this is a label, not a discount.
//   3. Growth and maturity, as before: growthMult = 1 + clamp(change_7d, -60, 120) / 100 x 0.25
//      (down from 0.5: seven-day moves are mostly noise), maturityMult = 0.6 + min(age, 1095) / 1095
//      x 0.4 (age unknown: 365 days).
//
//   implied = max(1, round(tvl_usd x multiple x growthMult x maturityMult))
//
// Every row also carries an interval, implied_low_usd to implied_high_usd: the point multiple
// times exp(p25) and exp(p75) of the fit's own residuals (log market cap minus fitted log market
// cap over the live-token protocols). The old interval blended the category's p25/p75 multiples
// and was 21x wide for the rank-1 row — no information in it; the residual interval is the
// market's own scatter around the fitted line. Ranks are set by the point estimate only.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and may add
// pre-token protocols below the watchlist floor: the early rows the radar exists to find. A protocol is
// pre-token when its index entry records no token on record (no market cap, no CoinGecko id, no
// symbol); the snapshot's live-token protocols are kept apart and shown as the market's own values,
// never mixed into the ranked board.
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
  min_category_live: 5,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-6';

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
  implied_value_usd: number;
  /** Point-estimate interval: the same growth/maturity multipliers on the p25/p75 multiples. */
  implied_low_usd: number;
  implied_high_usd: number;
  model: {
    base_multiple: number;
    multiple_source: 'blended' | 'scale';
    category_live_n: number;
    /** The scale multiple from the log-log fit at this protocol's TVL. */
    scale_multiple: number;
    /** The category's own median multiple (global median when the category has no live rows). */
    category_median: number;
    /** Blend weight on the category median: n / (n + 5). */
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
  implied_value_usd: number;
  implied_low_usd: number;
  implied_high_usd: number;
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
  rows: RadarRow[];
  live: LiveRow[];
  scatter: ScatterPoint[];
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

/** The three multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
  comparables: Comparables,
): { implied: number; low: number; high: number; multiple: number; multipleSource: 'blended' | 'scale'; categoryLiveN: number; scaleMultiple: number; categoryMedian: number; blendWeight: number; growthPct: number; growthMult: number; maturityMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const comp = comparableFor(protocol, comparables);
  const scale = scaleMultiple(protocol.tvl_usd, comparables);
  const w = comp.live_n / (comp.live_n + model.min_category_live);
  const clamp = (v: number): number => Math.min(comparables.clamp_high, Math.max(comparables.clamp_low, v));
  // Winsorise the category median BEFORE blending: one thin-category observation must not set the
  // price (Risk Curators' single live protocol sits at 2.975x, far above the market's p75 of
  // ~1.06x). categoryMedian below is the winsorised value actually blended, so the dashboard's
  // arithmetic reproduces the multiple.
  const categoryMedian = clamp(comp.median);
  // Geometric blend in log space: the scale curve is fitted there, so the blend lives there too.
  const multiple = clamp(Math.exp(w * Math.log(categoryMedian) + (1 - w) * Math.log(scale)));
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const value = (mult: number): number => Math.max(1, Math.round(protocol.tvl_usd * mult * growthMult * maturityMult));
  const implied = value(multiple);
  // Intervals: the point multiple times exp(p25) and exp(p75) of the fit's own residuals.
  // The old interval blended the category's p25/p75 multiples and ran 21x wide for the rank-1
  // row; the residual interval is the market's own scatter around the fitted line. When the fit
  // is unavailable, fall back to widening by the market-wide interquartile band.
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
  const low = value(lowMult);
  const high = value(highMult);
  return {
    implied,
    low: Math.min(low, implied),
    high: Math.max(high, implied),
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

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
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
    const v = impliedValue(p, snapshot.as_of, model, comparables);
    return { p, ...v };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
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
    implied_value_usd: s.implied,
    implied_low_usd: s.low,
    implied_high_usd: s.high,
    model: {
      // Full precision, not round4: the dashboard recomputes every row from these numbers, and a
      // rounded multiple made the page's recomputation disagree with the board by ~$0.1M (radar-5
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
  }));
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

/** How much capital one farm position needs, from the protocol's own TVL. */
export function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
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
 * list of names: the chain sets the gas, the category sets the action and the weekly habit, the TVL
 * sets the capital, the age sets the hold, and the last step is the breakeven plus the pro-rata
 * economics — gas for the setup, the weekly actions and the claim, plus the capital's opportunity
 * cost at 5% a year over the hold, against the expected value if the airdrop is 5% of the implied
 * value shared in proportion to TVL (labelled as an assumption). The safety advice that is the
 * same for every row (fresh wallet, claim only from the protocol's own page, keep a farm log) is
 * one generic note the dashboard shows above the steps, not a numbered step. So the plan for a
 * $2.7B protocol reads differently from the plan for a $50M one — and the verdict flips by row.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null, impliedValueUsd: number): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = gasFor(chain);
  const action = actionFor(p, capital, chain);
  const weekly = weeklyFor(p);
  const weeks = Math.max(1, Math.ceil(hold / 7));
  const gasTotal = gasUsdFor(chain) * (2 + weeks);
  const oppCost = capital * 0.05 * (hold / 365);
  const totalCost = gasTotal + oppCost;
  const hours = ((35 + 10 * weeks) / 60).toFixed(1);
  const share = capital / p.tvl_usd;
  const expected = share * 0.05 * impliedValueUsd;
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
      text: `Breakeven: total cost is about $${totalCost.toFixed(2)} — about $${gasTotal.toFixed(2)} of gas for the setup, ${weeks} weekly actions and the claim, plus $${oppCost.toFixed(2)} of capital cost at 5% a year over ${hold} days. Expected value (assumption: the airdrop is 5% of the ${fmtMoney(impliedValueUsd)} implied value, shared pro-rata by TVL): your $${capital} is ${(share * 100).toPrecision(2)}% of ${fmtMoney(p.tvl_usd)} TVL, so about $${expected.toFixed(2)} — ${verdict}.`,
      cost: `about $${totalCost.toFixed(2)} in total`,
      time: `about ${hours} hours over ${hold} days`,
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
    implied_value_usd: row.implied_value_usd,
    implied_low_usd: row.implied_low_usd,
    implied_high_usd: row.implied_high_usd,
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
  const board = buildBoard(snapshot, model);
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

// The token radar's model, radar-3: the snapshot fits its own curve.
//
// radar-2 priced a launch with a category median multiple and hand-set constants
// (growth weight 0.6, a maturity ramp, +4% a chain). radar-3 replaces the constants
// with a curve fitted on the snapshot's own listed protocols and prints what it found:
//
//   log(mcap) = a + a_category + b * log(TVL) + c_age * log(age_days)
//               + c_growth * (change_7d / 100)
//
//   training set = the 128 listed protocols with market cap > 0 and TVL > 0
//   (one record carries mcap -1, a data error, and is not a listed protocol)
//   a_category   = a ridge-shrunk intercept per category, only for categories with
//                  at least 3 comparables; thinner categories use the global curve
//   trim         = the worst 5% of residuals on each side are dropped and the fit
//                  is redone (6 + 6 of 128 rows)
//   c_growth     = fitted jointly, then shrunk toward 0 and capped at -1.5: in the
//                  listed sample a 7-day TVL spike predicts a LOWER market cap at the
//                  same TVL, because spikes are mostly temporary, so the model discounts
//                  them instead of rewarding them
//   age          = days from listed_at to the snapshot date; an unknown age is the
//                  listed set's median age, in fitting and in scoring alike, and the
//                  imputation is printed
//
// No protocol name is ever special-cased: the same function scores every row, and the
// dashboard states the fitted coefficients, the sample counts and the held-out error,
// so a reader can check every number. The fit and the 5-fold cross-validation run
// inside this file at build time; nothing about the curve is hardcoded.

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

/** The model's constants, as the dashboard states them. */
export interface ModelConstants {
  trim_each_tail: number;
  ridge_lambda: number;
  growth_shrink_cap: number;
  growth_floor: number;
  growth_cap: number;
  min_comps: number;
  pool_share: number;
  activity_mult_low: number;
  activity_mult_high: number;
}

export const MODEL: ModelConstants = {
  trim_each_tail: 6,
  ridge_lambda: 3,
  growth_shrink_cap: -1.5,
  growth_floor: -50,
  growth_cap: 100,
  min_comps: 3,
  pool_share: 0.05,
  activity_mult_low: 10,
  activity_mult_high: 20,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-3';

/** One category's fitted intercept: the curve it sits on, and how tight the fit is there. */
export interface CategoryFit {
  category: string;
  comps: number;
  intercept: number;
  resid_median: number | null;
}

/** What the build-time fit measured, printed on the dashboard and in the build log. */
export interface FitResult {
  n: number;
  trimmed: number;
  trimmed_slugs: string[];
  intercept: number;
  slope: number;
  age_coef: number;
  growth_fitted: number;
  growth_used: number;
  growth_shrunk: boolean;
  ridge_lambda: number;
  median_age_days: number;
  global_resid_median: number;
  categories: CategoryFit[];
}

/** One split's held-out medians, radar-2 against radar-3. */
export interface CvSplit {
  name: string;
  radar2: number;
  radar3: number;
}

/** The 5-fold cross-validation, three ways of cutting the folds. */
export interface CvResult {
  splits: CvSplit[];
}

/** One exclusion rule's count, for the dashboard's 758 accounting. */
export interface ExclusionCount {
  rule: string;
  count: number;
}

/** How the snapshot's 758 protocols are accounted for, in four groups. */
export interface Accounting {
  total: number;
  ranked: number;
  listed: number;
  token_no_mcap: number;
  excluded: number;
  exclusions: ExclusionCount[];
}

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
  model: {
    category_intercept: number;
    category_comps: number;
    growth_pct: number;
    growth_coef: number;
    age_coef: number;
    age_days: number | null;
    interval_mult: number;
    capital_usd: number;
    gas_total_usd: number;
    hold_days: number;
    ev_floor_usd: number;
    ev_x10_net_usd: number;
    ev_x20_net_usd: number;
    farm_efficiency_usd: number;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row. */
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
  interval_mult: number;
  category_intercept: number;
  category_comps: number;
  growth_coef: number;
  age_coef: number;
  capital_usd: number;
  gas_total_usd: number;
  hold_days: number;
  ev_floor_usd: number;
  ev_x10_net_usd: number;
  ev_x20_net_usd: number;
  farm_efficiency_usd: number;
  watchlist: boolean;
  farm_steps: string[];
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

/** Everything the dashboard needs: the board, the live set, the fit and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  fit: FitResult;
  cv: CvResult;
  accounting: Accounting;
  categories: CategoryFit[];
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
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

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** Gaussian elimination with partial pivoting; a near-singular direction stays 0. */
function solveLinear(a: number[][], b: number[]): number[] {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(m[r]![col]) > Math.abs(m[piv]![col])) piv = r;
    if (Math.abs(m[piv]![col]) < 1e-12) continue;
    if (piv !== col) {
      const t = m[col]!;
      m[col] = m[piv]!;
      m[piv] = t;
    }
    const d = m[col]![col]!;
    for (let r = col + 1; r < n; r++) {
      const f = m[r]![col]! / d;
      if (f === 0) continue;
      for (let c = col; c <= n; c++) m[r]![c]! -= f * m[col]![c]!;
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = m[r]![n]!;
    for (let c = r + 1; c < n; c++) s -= m[r]![c]! * x[c]!;
    x[r] = Math.abs(m[r]![r]!) < 1e-12 ? 0 : s / m[r]![r]!;
  }
  return x;
}

/** One listed protocol as a training row: log market cap against log TVL, log age and growth. */
interface TrainRow {
  slug: string;
  category: string;
  y: number;
  logTvl: number;
  logAge: number;
  growth: number;
}

/** The listed protocols with a positive market cap and TVL, as training rows. */
function trainingRows(snapshot: Snapshot, medianAge: number): TrainRow[] {
  const rows: TrainRow[] = [];
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const age = ageDays(snapshot.as_of, p.listed_at);
    const growth = Math.min(MODEL.growth_cap, Math.max(MODEL.growth_floor, finite(p.change_7d, 0))) / 100;
    rows.push({
      slug: p.slug,
      category: p.category ?? 'Uncategorised',
      y: Math.log(p.mcap_usd),
      logTvl: Math.log(p.tvl_usd),
      logAge: Math.log(Math.max(age ?? medianAge, 1)),
      growth,
    });
  }
  return rows;
}

/**
 * The ridge fit. Columns are [1, log TVL, log age, growth, category dummies...]; only the
 * dummy columns carry the ridge penalty, so a thin category's intercept is pulled toward the
 * global curve while the slope and the age and growth coefficients are fitted freely.
 * `fixedGrowth` pins the growth coefficient and fits the rest against y minus its contribution.
 */
function ridgeFit(rows: TrainRow[], dummyCats: string[], fixedGrowth: number | null): number[] {
  const useGrowth = fixedGrowth === null;
  const k = 4 + dummyCats.length - (useGrowth ? 0 : 1);
  const a: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const b = new Array<number>(k).fill(0);
  for (const r of rows) {
    const base = useGrowth
      ? [1, r.logTvl, r.logAge, r.growth]
      : [1, r.logTvl, r.logAge];
    const x = [...base, ...dummyCats.map((c) => (r.category === c ? 1 : 0))];
    const y = useGrowth ? r.y : r.y - fixedGrowth! * r.growth;
    for (let j = 0; j < k; j++) {
      b[j]! += x[j]! * y;
      for (let l = 0; l < k; l++) a[j]![l]! += x[j]! * x[l]!;
    }
  }
  const firstDummy = useGrowth ? 4 : 3;
  for (let j = firstDummy; j < k; j++) a[j]![j]! += MODEL.ridge_lambda;
  return solveLinear(a, b);
}

/** A fitted curve's prediction for one training row, in log space. */
function predictLog(beta: number[], row: TrainRow, dummyCats: string[], fixedGrowth: number | null): number {
  const growthCoef = fixedGrowth === null ? beta[3]! : fixedGrowth;
  const dummyBase = fixedGrowth === null ? 4 : 3;
  let v = beta[0]! + beta[1]! * row.logTvl + beta[2]! * row.logAge + growthCoef * row.growth;
  const idx = dummyCats.indexOf(row.category);
  if (idx !== -1) v += beta[dummyBase + idx]!;
  return v;
}

/**
 * Fit radar-3 on the snapshot's listed protocols: a first pass, a two-sided trim of the
 * worst residuals, a refit, and a shrinkage of the growth coefficient toward 0 when the
 * joint fit finds it steeply negative. Returns the measured coefficients, never constants.
 */
export function fitRadar3(snapshot: Snapshot): FitResult {
  const listed = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const knownAges = listed.map((p) => ageDays(snapshot.as_of, p.listed_at)).filter((a): a is number => a !== null);
  const medianAge = knownAges.length > 0 ? median(knownAges) : MODEL.unknown_age_days;
  const rows = trainingRows(snapshot, medianAge);
  const catCounts = new Map<string, number>();
  for (const r of rows) catCounts.set(r.category, (catCounts.get(r.category) ?? 0) + 1);
  const dummyCats = [...catCounts.entries()].filter(([, n]) => n >= MODEL.min_comps).map(([c]) => c).sort();

  const beta1 = ridgeFit(rows, dummyCats, null);
  const withResid = rows.map((r) => ({ r, resid: r.y - predictLog(beta1, r, dummyCats, null) }));
  withResid.sort((a, b) => a.resid - b.resid);
  const cut = MODEL.trim_each_tail;
  const dropped = [...withResid.slice(0, cut), ...withResid.slice(withResid.length - cut)];
  const dropSlugs = new Set(dropped.map((d) => d.r.slug));
  const kept = rows.filter((r) => !dropSlugs.has(r.slug));

  const beta2 = ridgeFit(kept, dummyCats, null);
  const growthFitted = beta2[3]!;
  let beta = beta2;
  let growthUsed = growthFitted;
  let growthShrunk = false;
  if (growthFitted < MODEL.growth_shrink_cap) {
    growthUsed = MODEL.growth_shrink_cap;
    growthShrunk = true;
    beta = ridgeFit(kept, dummyCats, growthUsed);
  }
  const dummyBase = growthShrunk ? 3 : 4;
  const growthIndex = growthShrunk ? -1 : 3;
  const residByCat = new Map<string, number[]>();
  const allResid: number[] = [];
  for (const r of kept) {
    const pred = predictLog(beta, r, dummyCats, growthShrunk ? growthUsed : null);
    const resid = Math.abs(r.y - pred);
    allResid.push(resid);
    const list = residByCat.get(r.category) ?? [];
    list.push(resid);
    residByCat.set(r.category, list);
  }
  const globalResid = median(allResid);
  const categories: CategoryFit[] = [...catCounts.entries()]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .map(([category, comps]) => {
      const idx = dummyCats.indexOf(category);
      const list = residByCat.get(category) ?? [];
      return {
        category,
        comps,
        intercept: idx === -1 ? 0 : round4(beta[dummyBase + idx]!),
        resid_median: list.length >= MODEL.min_comps ? round4(median(list)) : null,
      };
    });
  return {
    n: rows.length,
    trimmed: dropped.length,
    trimmed_slugs: dropped.map((d) => d.r.slug).sort(),
    intercept: round4(beta[0]!),
    slope: round4(beta[1]!),
    age_coef: round4(beta[2]!),
    growth_fitted: round4(growthFitted),
    growth_used: round4(growthUsed),
    growth_shrunk: growthShrunk,
    ridge_lambda: MODEL.ridge_lambda,
    median_age_days: Math.round(medianAge),
    global_resid_median: round4(globalResid),
    categories,
  };
}

/** radar-3's implied value for one protocol under a fitted curve. An unknown age scores
 *  at the listed set's median age, the same value the fit imputed for it. */
export function predictValue(fit: FitResult, p: SnapshotProtocol, asOf: string): { implied: number; growthPct: number; age: number | null; catIntercept: number; comps: number; intervalMult: number } {
  const age = ageDays(asOf, p.listed_at);
  const ageForModel = age ?? fit.median_age_days;
  const growthPct = Math.min(MODEL.growth_cap, Math.max(MODEL.growth_floor, finite(p.change_7d, 0)));
  const cat = fit.categories.find((c) => c.category === (p.category ?? 'Uncategorised'));
  const catIntercept = cat ? cat.intercept : 0;
  const comps = cat ? cat.comps : 0;
  const logVal = fit.intercept + catIntercept + fit.slope * Math.log(Math.max(p.tvl_usd, 1))
    + fit.age_coef * Math.log(Math.max(ageForModel, 1)) + fit.growth_used * (growthPct / 100);
  const resid = cat && cat.resid_median !== null ? cat.resid_median : fit.global_resid_median;
  return {
    implied: Math.max(1, Math.round(Math.exp(logVal))),
    growthPct,
    age,
    catIntercept,
    comps,
    intervalMult: round4(Math.exp(resid)),
  };
}

/** radar-2's calibration, restricted to a training fold: category median ratios, shrunk. */
function radar2Calibrate(train: SnapshotProtocol[]): { global: number; byCategory: Map<string, number> } {
  const ratios = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of train) {
    if (p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0) {
      const r = p.mcap_usd / p.tvl_usd;
      all.push(r);
      const key = p.category ?? 'Uncategorised';
      const list = ratios.get(key) ?? [];
      list.push(r);
      ratios.set(key, list);
    }
  }
  const global = all.length > 0 ? median(all) : 0.25;
  const byCategory = new Map<string, number>();
  for (const [category, list] of ratios) {
    const med = median(list);
    byCategory.set(category, list.length >= 3 ? (list.length * med + 3 * global) / (list.length + 3) : global);
  }
  return { global, byCategory };
}

/** radar-2's implied value: median multiple, hand-set growth, maturity and chain terms. */
function radar2Implied(p: SnapshotProtocol, asOf: string, calib: { global: number; byCategory: Map<string, number> }): number {
  const catMult = calib.byCategory.get(p.category ?? 'Uncategorised') ?? calib.global;
  const growthPct = Math.min(100, Math.max(-50, finite(p.change_7d, 0)));
  const growthMult = 1 + (growthPct / 100) * 0.6;
  const age = ageDays(asOf, p.listed_at) ?? 365;
  const maturityMult = 0.55 + (Math.min(Math.max(age, 0), 1460) / 1460) * 0.45;
  const chainMult = 1 + 0.04 * Math.min(Math.max(p.chains.length - 1, 0), 5);
  return Math.max(1, Math.round(p.tvl_usd * catMult * growthMult * maturityMult * chainMult));
}

/** FNV-1a hash of a slug, for the hash fold split. */
function hashSlug(slug: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < slug.length; i++) {
    h ^= slug.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/** The error multiple of one prediction against the market's own value. */
function errorMultiple(pred: number, truth: number): number {
  return Math.max(pred / truth, truth / pred);
}

/**
 * The 5-fold cross-validation on the listed protocols, three ways of cutting the folds:
 * slug order, contiguous blocks, and slug hash. Each fold fits both models on its training
 * four-fifths only, so the medians are held-out, not in-sample.
 */
export function crossValidate(snapshot: Snapshot): CvResult {
  const listed = snapshot.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
    .sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  const n = listed.length;
  const chunk = Math.ceil(n / 5);
  const splits: CvSplit[] = [];
  const foldOf = [
    { name: 'slug order', fn: (i: number) => i % 5 },
    { name: 'contiguous blocks', fn: (i: number) => Math.floor(i / chunk) },
    { name: 'slug hash', fn: (i: number) => hashSlug(listed[i]!.slug) % 5 },
  ];
  for (const split of foldOf) {
    const err2: number[] = [];
    const err3: number[] = [];
    for (let fold = 0; fold < 5; fold++) {
      const train = listed.filter((_, i) => split.fn(i) !== fold);
      const test = listed.filter((_, i) => split.fn(i) === fold);
      const calib2 = radar2Calibrate(train);
      const sub = { ...snapshot, protocols: train };
      const fit3 = fitRadar3(sub);
      for (const p of test) {
        const truth = p.mcap_usd!;
        err2.push(errorMultiple(radar2Implied(p, snapshot.as_of, calib2), truth));
        err3.push(errorMultiple(predictValue(fit3, p, snapshot.as_of).implied, truth));
      }
    }
    splits.push({ name: split.name, radar2: round4(median(err2)), radar3: round4(median(err3)) });
  }
  return { splits };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Categories that are products of another token, not launches of their own: wrapped, staked and
 *  bridged forms of assets that already trade, and exchanges themselves. The watchlist applies the
 *  same test; the board states it rather than ranking WBTC as an undiscovered launch. */
const PRODUCT_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const PRODUCT_WORDS = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Why a pre-token protocol is excluded, or null when it may rank. */
export function exclusionReason(p: SnapshotProtocol): string | null {
  if (p.category !== null && PRODUCT_CATEGORIES.has(p.category)) return 'product category';
  if (PRODUCT_WORDS.test(p.name)) return 'wrapped / staked name';
  if (EXCHANGE_PREFIX.test(p.name)) return 'exchange prefix';
  if (VERSIONED.test(p.name)) return 'version suffix';
  return null;
}

/** Whether a protocol is one the board may rank: pre-token, and not a wrapped, staked, bridged or
 *  exchange product of a token that already trades, and not a versioned pool of another protocol. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && exclusionReason(p) === null;
}

/** How the snapshot's protocols split into the four groups the dashboard accounts for. */
export function accountSnapshot(snapshot: Snapshot, ranked: number): Accounting {
  let listed = 0;
  let tokenNoMcap = 0;
  let excluded = 0;
  const counts = new Map<string, number>();
  for (const p of snapshot.protocols) {
    if (p.mcap_usd !== null && p.mcap_usd > 0) {
      listed++;
    } else if (p.gecko_id !== null || p.symbol !== null) {
      tokenNoMcap++;
    } else {
      const reason = exclusionReason(p);
      if (reason !== null) {
        excluded++;
        counts.set(reason, (counts.get(reason) ?? 0) + 1);
      }
    }
  }
  const exclusions: ExclusionCount[] = ['product category', 'wrapped / staked name', 'exchange prefix', 'version suffix']
    .map((rule) => ({ rule, count: counts.get(rule) ?? 0 }));
  return { total: snapshot.protocols.length, ranked, listed, token_no_mcap: tokenNoMcap, excluded, exclusions };
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, fit: FitResult): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the rankability filter would skip.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every other rankable pre-token protocol, not a capped sample — a radar that
  // truncates its universe hides exactly the rows it exists to find.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p)) chosen.set(p.slug, p);
  }

  const scored = [...chosen.values()].map((p) => {
    const v = predictValue(fit, p, snapshot.as_of);
    return { p, ...v };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => {
    const plan = farmPlan(s.p, s.age, s.implied);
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
      implied_value_usd: s.implied,
      model: {
        category_intercept: s.catIntercept,
        category_comps: s.comps,
        growth_pct: s.growthPct,
        growth_coef: fit.growth_used,
        age_coef: fit.age_coef,
        age_days: s.age,
        interval_mult: s.intervalMult,
        capital_usd: plan.capital,
        gas_total_usd: plan.gasTotal,
        hold_days: plan.holdDays,
        ev_floor_usd: plan.evFloor,
        ev_x10_net_usd: plan.evX10Net,
        ev_x20_net_usd: plan.evX20Net,
        farm_efficiency_usd: plan.efficiency,
      },
      farm_steps: plan.steps.map(stepText),
    };
  });
}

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

/** The cheapest chain to transact on, and what a first transaction there costs. */
function cheapestChain(p: SnapshotProtocol): { chain: string; firstTxUsd: number } {
  const tiers: Record<string, number> = { Solana: 0.1, Polygon: 0.1, Base: 0.5, Arbitrum: 0.5, Optimism: 0.5 };
  let best = { chain: chainOf(p), firstTxUsd: 2 };
  for (const c of p.chains) {
    const cost = tiers[c] ?? (c === 'Ethereum' ? 8 : 2);
    if (cost < best.firstTxUsd) best = { chain: c, firstTxUsd: cost };
  }
  return best;
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's core action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the supply position open.`;
  if (c.includes('cdp')) return `Deposit $${capital} of collateral in ${name} on ${chain} and mint a small amount of its stablecoin against it.`;
  if (c.includes('dex')) return `Provide $${capital} of liquidity to ${name}'s most-used pool on ${chain} and keep the LP position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name}, then use the bridged funds in one app on the far side.`;
  if (c.includes('restak')) return `Restake $${capital} of liquid staking tokens through ${name} on ${chain} and keep the receipt token.`;
  if (c.includes('staking')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the liquid receipt.`;
  if (c.includes('derivative') || c.includes('perpetual')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedged position.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the vault shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold it.`;
  if (c.includes('rwa')) return `Mint $${capital} of ${name}'s yield asset on ${chain} and hold it in the farming wallet.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy active.`;
  if (c.includes('prediction')) return `Fund $${capital} and take one position in an open market on ${name}.`;
  if (c.includes('basis')) return `Open a $${capital} delta-neutral basis position through ${name} on ${chain}.`;
  if (c.includes('yield')) return `Deposit $${capital} into ${name}'s main yield vault on ${chain} and keep the shares.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** The category's second qualifying action: the one that separates a farmer from a passer-by. */
function secondActionFor(p: SnapshotProtocol, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend')) return `Borrow a small amount against the supply on ${name} and repay it a week later, so the wallet shows both sides of the market.`;
  if (c.includes('cdp')) return `Repay part of the minted stablecoin on ${name} and adjust the collateral once, keeping the vault safely above its liquidation ratio.`;
  if (c.includes('dex')) return `Route two swaps a week through ${name} on ${chain} in the same wallet that holds the LP position.`;
  if (c.includes('bridge')) return `Bridge a smaller amount back through ${name} a week later, so the wallet has round-trip volume in both directions.`;
  if (c.includes('staking') || c.includes('restak')) return `Use the receipt token once in a second protocol on ${chain}, so the wallet shows the staking position is active, not parked.`;
  if (c.includes('derivative') || c.includes('perpetual')) return `Close and reopen the hedge once a week on ${name} so the wallet builds a real trading history, not one deposit.`;
  if (c.includes('curator') || c.includes('allocator')) return `Move a small part of the deposit between two ${name} vaults once, so the wallet shows an allocation decision.`;
  return `Make one more qualifying action on ${name} each week — a deposit, a swap, a vote or a claim — always from the same wallet.`;
}

/** The category's named risk: what can actually hurt the farmer, and the guard against it. */
function riskFor(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp')) return `Risk: liquidation if collateral falls. Keep the health factor above 1.6 on ${name} and check it weekly; never farm with borrowed size you cannot top up.`;
  if (c.includes('bridge')) return `Risk: bridge contracts are the most-hacked contracts in DeFi. Keep the bridged amount small, split crossings over two days, and never leave more on ${name} than the farm is worth.`;
  if (c.includes('derivative') || c.includes('perpetual')) return `Risk: funding and liquidation on leveraged positions. Keep leverage at 1x on ${name}; the farm is the activity record, not the trade.`;
  if (c.includes('staking') || c.includes('restak')) return `Risk: slashing and receipt-token depeg. Check ${name}'s withdrawal queue before you need the funds out; unstaking can take days.`;
  if (c.includes('stable') || c.includes('basis')) return `Risk: depeg. Watch the asset's price weekly; if it trades under $0.98 for two days, exit the ${name} position first and ask questions later.`;
  if (c.includes('rwa')) return `Risk: redemption windows and issuer terms. Read ${name}'s redemption page before depositing; some assets only redeem on set dates.`;
  return `Risk: smart-contract failure is never zero. Farm ${name} only with the one wallet sized for it, and withdraw to your main wallet after each claim.`;
}

/** Money with two decimals, a leading minus for a loss. */
function usd2(n: number): string {
  const v = Math.round(Math.abs(n) * 100) / 100;
  return (n < 0 ? '-$' : '$') + v.toFixed(2);
}

/**
 * A protocol's farm plan: a dated schedule (Day 0, Day 1, Day 7, Day 14/30, monthly), the
 * totals, and the expected value. The EV is a pro-rata floor: the airdrop pool is assumed to
 * be 5% of the implied value and a farmer's share is capital / TVL, so a small wallet against
 * billions of TVL is diluted to cents — that is the floor, not the verdict. Real airdrops pay
 * mostly by activity and points, so the plan also shows the activity-weighted scenarios: the
 * same position paying 10x and 20x the pro-rata share, net of gas.
 */
export interface FarmPlan {
  steps: FarmStep[];
  capital: number;
  gasTotal: number;
  holdDays: number;
  evFloor: number;
  evX10Net: number;
  evX20Net: number;
  efficiency: number;
}

export function farmPlan(p: SnapshotProtocol, age: number | null, implied: number): FarmPlan {
  const cheap = cheapestChain(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const setupGas = capital >= 150 ? 8 : 4;
  const weeklyGas = 2 * Math.ceil(hold / 7);
  const gasTotal = Math.round((cheap.firstTxUsd + setupGas + weeklyGas) * 100) / 100;
  const evFloor = MODEL.pool_share * implied * (capital / Math.max(p.tvl_usd, 1));
  const evX10Net = Math.round((10 * evFloor - gasTotal) * 100) / 100;
  const evX20Net = Math.round((20 * evFloor - gasTotal) * 100) / 100;
  const efficiency = Math.round((MODEL.pool_share * implied * (100 / Math.max(p.tvl_usd, 1))) * 100) / 100;
  const maintainDay = hold >= 60 ? 30 : 14;
  const steps: FarmStep[] = [
    {
      text: `Day 0 — Use a fresh wallet that holds only the funds you plan to farm ${p.name} with, and keep its seed phrase offline. Top it up with gas on ${cheap.chain}, the cheapest chain this protocol runs on.`,
      cost: `${usd2(cheap.firstTxUsd)} of gas for the first transaction`,
      time: '5 minutes',
    },
    {
      text: `Day 1 — ${actionFor(p, capital, cheap.chain)}`,
      cost: `$${capital} of capital and about $${setupGas} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: `Day 7 — ${secondActionFor(p, cheap.chain)}`,
      cost: 'about $2 of gas',
      time: '10 minutes',
    },
    {
      text: `Day ${maintainDay} to ${hold} — Hold the ${p.name} position for at least ${hold} days so the activity is counted in more than one snapshot, repeating the weekly action each week.`,
      cost: `about $2 of gas a week; the $${capital} stays in the position`,
      time: `${hold} days total`,
    },
    {
      text: riskFor(p),
      cost: 'no fee; the check is the cost',
      time: '5 minutes a week',
    },
    {
      text: `Totals and expected value — capital $${capital}, gas ${usd2(gasTotal)}, ${hold} days. Expected value, pro-rata floor (5% pool): ${usd2(evFloor)}. Activity-weighted: x10 net ${usd2(evX10Net)}, x20 net ${usd2(evX20Net)} after gas. Farm efficiency: ${usd2(efficiency)} per $100. Before you withdraw, claim only from the rewards link ${p.name} itself publishes.`,
      cost: `${usd2(gasTotal)} of gas in total`,
      time: `${hold} days`,
    },
  ];
  return { steps, capital, gasTotal, holdDays: hold, evFloor: Math.round(evFloor * 100) / 100, evX10Net, evX20Net, efficiency };
}

/** The live-token protocols, by market cap, for the dashboard's Live token view: all of them, not a sample. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0)
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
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

/** A board row's compact form for data.js, farm plan included so the page and the board agree. */
export function radarRow(row: BoardRow, watchlist: Set<string>): RadarRow {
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
    interval_mult: row.model.interval_mult,
    category_intercept: row.model.category_intercept,
    category_comps: row.model.category_comps,
    growth_coef: row.model.growth_coef,
    age_coef: row.model.age_coef,
    capital_usd: row.model.capital_usd,
    gas_total_usd: row.model.gas_total_usd,
    hold_days: row.model.hold_days,
    ev_floor_usd: row.model.ev_floor_usd,
    ev_x10_net_usd: row.model.ev_x10_net_usd,
    ev_x20_net_usd: row.model.ev_x20_net_usd,
    farm_efficiency_usd: row.model.farm_efficiency_usd,
    watchlist: watchlist.has(row.slug),
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const fit = fitRadar3(snapshot);
  const cv = crossValidate(snapshot);
  const board = buildBoard(snapshot, fit);
  const live = liveRows(snapshot);
  const accounting = accountSnapshot(snapshot, board.length);
  const watchlist = new Set(snapshot.watchlist);
  const early = board.filter((r) => !watchlist.has(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model: MODEL,
    model_version: MODEL_VERSION,
    fit,
    cv,
    accounting,
    categories: fit.categories,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map((r) => radarRow(r, watchlist)),
    live,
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
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}

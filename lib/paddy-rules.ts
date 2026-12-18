/**
 * How a mill turns a truck's net weight into the weight it pays for: the
 * moisture and impurity rule each mill sets for itself (Production settings).
 * Pure, so the intake form, the settings preview and the server share it.
 *
 * Myanmar has no published rule: 14% is the reference behind the floor price
 * and each mill sets its own cut, usually a table by moisture band, a lower
 * price, or more pounds counted as one basket (IGC mill survey, 2020).
 */

/** table: % of the weight off by band · shrink: the exact water lost · perPoint: a flat % per point
 *  · price: % off the price by band · basket: more pounds counted as one basket by band. */
export const METHODS = ["table", "shrink", "perPoint", "price", "basket"] as const;
export type DeductMethod = (typeof METHODS)[number];
export const BAND_METHODS = ["table", "price", "basket"] as const;
export type BandMethod = (typeof BAND_METHODS)[number];

/** Paddy wetter than the previous band and up to `upTo` % gets `v`. */
export type Band = { upTo: number; v: number };

export type PaddyRule = {
  target: number;
  method: DeductMethod;
  pctPerPoint: number;
  bands: Record<BandMethod, Band[]>;
  impurity: "full" | "allowance" | "none";
  allowance: number;
  stdLb: number;
  roundKg: 1 | 0.1;
  roundKs: 1 | 10 | 100;
};

/** Example figures until the owner sets the mill's own (the table is the owner's own example). */
export const DEFAULT_RULE: PaddyRule = {
  target: 14,
  method: "table",
  pctPerPoint: 1,
  bands: {
    table: [{ upTo: 15, v: 1 }, { upTo: 16, v: 2.5 }, { upTo: 17, v: 4 }, { upTo: 18, v: 5.5 }, { upTo: 20, v: 8 }, { upTo: 22, v: 11 }, { upTo: 25, v: 15 }],
    price: [{ upTo: 17, v: 2 }, { upTo: 20, v: 9 }, { upTo: 25, v: 15 }],
    basket: [{ upTo: 16, v: 47 }, { upTo: 18, v: 48 }, { upTo: 21, v: 50 }, { upTo: 24, v: 52 }],
  },
  impurity: "full",
  allowance: 1,
  stdLb: 46,
  roundKg: 1,
  roundKs: 1,
};

export type Deduction = {
  waterKg: number; dirtKg: number; payableKg: number;
  /** % off the price (price method only). */
  priceCut: number;
  band: Band | null;
  /** Wetter than the last band: its figure was used. */
  over: boolean;
};

const roundTo = (v: number, step: number) => step === 1 ? Math.round(v) : Math.round(v * 10) / 10;

export function deduct(r: PaddyRule, netKg: number, moisture: number, impurity: number): Deduction {
  const dirtPct = r.impurity === "none" ? 0 : r.impurity === "allowance" ? Math.max(0, impurity - r.allowance) : impurity;
  const dirtKg = roundTo((netKg * dirtPct) / 100, r.roundKg);
  const excess = Math.max(0, moisture - r.target);
  let water = 0, priceCut = 0, band: Band | null = null, over = false;
  if (excess > 0) {
    if (r.method === "shrink") water = (netKg * excess) / (100 - r.target);
    else if (r.method === "perPoint") water = (netKg * excess * r.pctPerPoint) / 100;
    else {
      const bands = r.bands[r.method];
      band = bands.find((b) => moisture <= b.upTo) ?? null;
      if (!band && bands.length) { band = bands[bands.length - 1]; over = true; }
      if (band && r.method === "table") water = (netKg * band.v) / 100;
      if (band && r.method === "basket") water = netKg * (1 - r.stdLb / band.v);
      if (band && r.method === "price") priceCut = band.v;
    }
  }
  const waterKg = roundTo(water, r.roundKg);
  return { waterKg, dirtKg, payableKg: Math.max(0, roundTo(netKg - waterKg - dirtKg, r.roundKg)), priceCut, band, over };
}

export const roundMoney = (r: PaddyRule, ks: number) => Math.round(ks / r.roundKs) * r.roundKs;

/** What is wrong with a rule, as a key under mill.set.err, or null. */
export function ruleError(r: PaddyRule): string | null {
  const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  if (!num(r.target) || r.target < 8 || r.target > 20) return "target";
  if (!METHODS.includes(r.method)) return "method";
  if (!num(r.pctPerPoint) || r.pctPerPoint <= 0 || r.pctPerPoint > 10) return "perPoint";
  if (!["full", "allowance", "none"].includes(r.impurity)) return "impurity";
  if (!num(r.allowance) || r.allowance < 0 || r.allowance > 10) return "allowance";
  if (!num(r.stdLb) || r.stdLb < 30 || r.stdLb > 80) return "stdLb";
  if (![1, 0.1].includes(r.roundKg) || ![1, 10, 100].includes(r.roundKs)) return "rounding";
  for (const m of BAND_METHODS) {
    const bands = r.bands?.[m];
    if (!Array.isArray(bands) || bands.length > 20) return "bands";
    if (m === r.method && bands.length === 0) return "bandsEmpty";
    let upTo = r.target, v = m === "basket" ? r.stdLb : 0;
    for (const b of bands) {
      if (!num(b.upTo) || !num(b.v) || b.upTo <= upTo || b.upTo > 40) return "bandsRise";
      // Wetter paddy never loses less than drier paddy.
      if (b.v < v || (m !== "basket" && b.v > 50) || (m === "basket" && b.v > 80)) return "bandsValue";
      upTo = b.upTo; v = b.v;
    }
  }
  return null;
}

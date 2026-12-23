/**
 * What the mill charges to mill a customer's own paddy (toll milling, ကြိတ်ခ):
 * the rule each mill sets for itself (Production settings). Pure, so the output
 * form, the settings preview and the server share it.
 *
 * Myanmar mills mostly charge per bag of rice that comes out (about 1,330 Ks
 * per 108 lb bag at small mills and 1,450 Ks at medium and large mills, Aug
 * 2023, IFPRI); village mills charge per basket of paddy, and less when they
 * keep the bran. Husk stays at the mill as fuel.
 */

/** riceBag: per bag of rice out · paddyTin: per basket of paddy in · riceKg: per kg of rice out. */
export const FEE_BASES = ["riceBag", "paddyTin", "riceKg"] as const;
export type FeeBasis = (typeof FEE_BASES)[number];
export const SETTLES = ["cash", "kind", "hybrid"] as const;
export type Settle = (typeof SETTLES)[number];
export const KEEPABLE = ["broken", "bran"] as const;
export type Keepable = (typeof KEEPABLE)[number];

export type TollRule = {
  basis: FeeBasis;
  /** Ks per bag, per basket or per kg. */
  rate: number;
  /** The rice bag the fee counts, in kg (108 lb = 49 kg). */
  bagKg: number;
  /** Broken rice counts as rice for a fee on rice out. */
  countBroken: boolean;
  /** The ways a customer may pay, in the order offered. */
  settles: Settle[];
  /** What the mill keeps when paid in kind, and when it keeps part and takes the rest in cash. */
  kindKeeps: Keepable[];
  hybridKeeps: Keepable[];
  /** Ks per kg of what the mill keeps. */
  prices: Record<Keepable, number>;
  /** Ks per basket when the mill dries the customer's paddy; 0 charges nothing. */
  dryingFee: number;
  /** Ks per basket for the workers who load, carry and spread the customer's paddy; 0 charges nothing. */
  labourFee: number;
  roundKs: 1 | 10 | 100;
};

/** Example figures until the owner sets the mill's own (fee: IFPRI, Aug 2023). */
export const DEFAULT_TOLL: TollRule = {
  basis: "riceBag",
  rate: 1450,
  bagKg: 49,
  countBroken: false,
  settles: ["cash", "kind", "hybrid"],
  kindKeeps: ["broken", "bran"],
  hybridKeeps: ["bran"],
  prices: { broken: 1200, bran: 500 },
  dryingFee: 0,
  labourFee: 0,
  roundKs: 10,
};

/** What a customer takes home from a run, by product; husk stays at the mill as fuel. */
export const BACK_KEYS = ["headA", "headB", "brokenA", "brokenB", "bran"] as const;
export type BackKey = (typeof BACK_KEYS)[number];
export type BackKg = Record<BackKey, number>;

export type MilledBatch = { paddyTins: number; headKg: number; brokenKg: number; branKg: number; dried: boolean };
export type TollFee = {
  /** Bags, baskets or kg the fee is counted on. */
  units: number;
  milling: number; drying: number; labour: number;
  /** Milling, drying and the workers' fee: what a cash customer pays. */
  cash: number;
  kind: { value: number; pays: number };
  hybrid: { value: number; pays: number };
};

const round = (r: TollRule, ks: number) => Math.round(ks / r.roundKs) * r.roundKs;

export function tollFee(r: TollRule, b: MilledBatch): TollFee {
  const riceKg = b.headKg + (r.countBroken ? b.brokenKg : 0);
  const units = r.basis === "paddyTin" ? b.paddyTins : r.basis === "riceBag" ? riceKg / r.bagKg : riceKg;
  const milling = round(r, units * r.rate);
  const drying = b.dried ? round(r, b.paddyTins * r.dryingFee) : 0;
  const labour = round(r, b.paddyTins * r.labourFee);
  const cash = milling + drying + labour;
  const worth = (keeps: Keepable[]) => round(r, keeps.reduce((s, k) => s + (k === "broken" ? b.brokenKg : b.branKg) * r.prices[k], 0));
  // In kind the kept goods are the whole fee, worth more or less; drying and the workers are still owed in cash.
  const kindValue = worth(r.kindKeeps), hybridValue = worth(r.hybridKeeps);
  return {
    units, milling, drying, labour, cash,
    kind: { value: kindValue, pays: drying + labour },
    hybrid: { value: hybridValue, pays: Math.max(0, cash - hybridValue) },
  };
}

export type FeeParts = { milling: number; drying: number; labour: number };

/** What the customer pays in cash, fee by fee. Goods the mill keeps pay the milling fee first, then the workers, then the drying. */
export function feeParts(f: TollFee, settle: Settle): FeeParts {
  if (settle === "kind") return { milling: 0, drying: f.drying, labour: f.labour };
  let kept = settle === "hybrid" ? f.hybrid.value : 0;
  const left = (ks: number) => { const paid = Math.min(kept, ks); kept -= paid; return ks - paid; };
  const milling = left(f.milling), labour = left(f.labour), drying = left(f.drying);
  return { milling, drying, labour };
}

/** What is wrong with a rule, as a key under mill.fee.err, or null. */
export function tollError(r: TollRule): string | null {
  const num = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
  if (!FEE_BASES.includes(r.basis)) return "basis";
  if (!num(r.rate, 0, 1_000_000) || r.rate <= 0) return "rate";
  if (!num(r.bagKg, 10, 100)) return "bagKg";
  if (typeof r.countBroken !== "boolean") return "basis";
  const sub = <T extends string>(xs: unknown, all: readonly T[]) => Array.isArray(xs) && xs.every((x) => all.includes(x)) && new Set(xs).size === xs.length;
  if (!sub(r.settles, SETTLES) || r.settles.length === 0) return "settles";
  if (!sub(r.kindKeeps, KEEPABLE) || !sub(r.hybridKeeps, KEEPABLE)) return "keeps";
  if (r.settles.includes("kind") && r.kindKeeps.length === 0) return "keeps";
  if (r.settles.includes("hybrid") && r.hybridKeeps.length === 0) return "keeps";
  if (!num(r.prices?.broken, 0, 1_000_000) || !num(r.prices?.bran, 0, 1_000_000)) return "prices";
  if (!num(r.dryingFee, 0, 1_000_000)) return "dryingFee";
  if (!num(r.labourFee, 0, 1_000_000)) return "labourFee";
  if (![1, 10, 100].includes(r.roundKs)) return "rounding";
  return null;
}

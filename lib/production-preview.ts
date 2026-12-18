// PREVIEW ONLY (2026-12-17): sample data for the production screens, so the
// owner can see them before they are built for real. Nothing here touches the
// database; the real module replaces this file.

export const KG_PER_TIN: Record<string, number> = { "ပေါ်ဆန်း": 20.9, "မနောသုခ": 20.4, "ရွှေဘို": 20.6 };
export const BAG_KG = 50;
/** Set price per kg for the by-products (the owner's pick: rice carries the rest of the paddy cost). */
export const BYPRODUCT_PRICE = { broken: 1200, bran: 500, husk: 50 };

export type Stage = "WEIGH_IN" | "PADDY_STORE" | "DRYING" | "READY_TO_MILL" | "MILLING" | "REVIEW" | "READY_TO_PACK" | "PACKED" | "DISPATCHED";
/** The board's columns, in the order the paddy moves. */
export const COLUMNS: { key: string; stages: Stage[] }[] = [
  { key: "intake", stages: ["WEIGH_IN", "PADDY_STORE"] },
  { key: "drying", stages: ["DRYING", "READY_TO_MILL"] },
  { key: "milling", stages: ["MILLING", "REVIEW"] },
  { key: "packing", stages: ["READY_TO_PACK", "PACKED"] },
  { key: "dispatch", stages: ["DISPATCHED"] },
];

export type Output = { head: number; broken: number; bran: number; husk: number; loss: number };
export type Batch = {
  no: string; date: string; variety: string; owner: "OWN" | "CUSTOMER"; customer?: string; supplier?: string;
  line: "Mill A" | "Mill B"; shift: "Day" | "Night"; operator: string; stage: Stage;
  tins: number; paddyKg: number; dryKg?: number; out?: Output; moisture: number;
  /** Own paddy only: what the paddy cost, MMK per tin. */
  costPerTin?: number; feePerTin?: number;
  /** [time, event (mill.batch.event.*), the event's one value if it has one] */
  history: [string, string, string?][];
};

const b = (x: Omit<Batch, "paddyKg"> & { paddyKg?: number }): Batch => ({ ...x, paddyKg: x.paddyKg ?? Math.round(x.tins * KG_PER_TIN[x.variety]) });

export const BATCHES: Batch[] = [
  b({ no: "MIL-2026-028", date: "2026-12-17", variety: "ပေါ်ဆန်း", owner: "OWN", supplier: "ဦးကျော်ဝင်း", line: "Mill A", shift: "Day", operator: "ကိုဇော်", stage: "WEIGH_IN", tins: 120, moisture: 17.5, costPerTin: 14200, history: [["13:20", "planned"]] }),
  b({ no: "MIL-2026-027", date: "2026-12-17", variety: "ရွှေဘို", owner: "CUSTOMER", customer: "ဒေါ်လှမြင့်", line: "Mill B", shift: "Day", operator: "ကိုမင်း", stage: "PADDY_STORE", tins: 155, moisture: 14.2, feePerTin: 900, history: [["12:40", "received"]] }),
  b({ no: "MIL-2026-026", date: "2026-12-17", variety: "မနောသုခ", owner: "OWN", supplier: "ဦးထွန်းအောင်", line: "Mill A", shift: "Day", operator: "ကိုဇော်", stage: "DRYING", tins: 118, moisture: 18.1, costPerTin: 12800, history: [["11:10", "received"], ["11:35", "dryStart"]] }),
  b({ no: "MIL-2026-025", date: "2026-12-17", variety: "မနောသုခ", owner: "OWN", supplier: "ဦးထွန်းအောင်", line: "Mill B", shift: "Day", operator: "ကိုမင်း", stage: "READY_TO_MILL", tins: 74, dryKg: 1448, moisture: 13.8, costPerTin: 12800, history: [["09:40", "received"], ["10:00", "dryStart"], ["11:20", "dryEnd"]] }),
  b({ no: "MIL-2026-024", date: "2026-12-17", variety: "ပေါ်ဆန်း", owner: "OWN", supplier: "ဦးထွန်းအောင်", line: "Mill A", shift: "Day", operator: "ကိုဇော်", stage: "REVIEW", tins: 48, paddyKg: 1000, dryKg: 1000, moisture: 13.5, costPerTin: 14200,
    out: { head: 520, broken: 130, bran: 95, husk: 205, loss: 50 },
    history: [["09:55", "scheduled"], ["10:15", "received"], ["10:30", "dryStart"], ["11:25", "dryEnd"], ["11:30", "millStart"], ["12:00", "output"]] }),
  b({ no: "MIL-2026-023", date: "2026-12-17", variety: "ရွှေဘို", owner: "OWN", supplier: "ဒေါ်မြ", line: "Mill B", shift: "Day", operator: "ကိုမင်း", stage: "MILLING", tins: 97, dryKg: 1960, moisture: 13.9, costPerTin: 13100, history: [["08:30", "received"], ["10:40", "millStart"]] }),
  b({ no: "MIL-2026-022", date: "2026-12-17", variety: "မနောသုခ", owner: "CUSTOMER", customer: "ဦးသန်းဌေး", line: "Mill B", shift: "Day", operator: "ကိုမင်း", stage: "READY_TO_PACK", tins: 74, dryKg: 1500, moisture: 14.0, feePerTin: 900,
    out: { head: 760, broken: 194, bran: 150, husk: 318, loss: 78 }, history: [["07:15", "received"], ["09:20", "output"], ["09:40", "approved"]] }),
  b({ no: "MIL-2026-021", date: "2026-12-17", variety: "ပေါ်ဆန်း", owner: "OWN", supplier: "ဦးကျော်ဝင်း", line: "Mill A", shift: "Day", operator: "ကိုဇော်", stage: "PACKED", tins: 38, paddyKg: 800, dryKg: 800, moisture: 13.6, costPerTin: 14200,
    out: { head: 400, broken: 93, bran: 78, husk: 168, loss: 61 }, history: [["06:30", "received"], ["08:50", "output"], ["09:05", "approved"], ["09:45", "packed", "8"]] }),
  b({ no: "MIL-2026-020", date: "2026-12-16", variety: "ရွှေဘို", owner: "OWN", supplier: "ဒေါ်မြ", line: "Mill B", shift: "Night", operator: "ကိုအောင်", stage: "DISPATCHED", tins: 228, paddyKg: 4700, dryKg: 4650, moisture: 13.4, costPerTin: 13100,
    out: { head: 2350, broken: 544, bran: 450, husk: 980, loss: 326 }, history: [["Dec 16", "milled"], ["Dec 17 08:10", "dispatched", "စိန်ကုန်သည်"]] }),
  b({ no: "MIL-2026-019", date: "2026-12-16", variety: "ပေါ်ဆန်း", owner: "CUSTOMER", customer: "ဒေါ်လှမြင့်", line: "Mill A", shift: "Night", operator: "ကိုအောင်", stage: "DISPATCHED", tins: 191, paddyKg: 4000, dryKg: 3980, moisture: 13.5, feePerTin: 900,
    out: { head: 2010, broken: 471, bran: 390, husk: 840, loss: 269 }, history: [["Dec 16", "milled"], ["Dec 17 07:30", "returned"]] }),
];

export const batch = (no: string) => BATCHES.find((x) => x.no === no);

/** Input against output: yields, and the weight nobody has accounted for. */
export function balance(x: Batch) {
  const input = x.dryKg ?? x.paddyKg;
  const o = x.out;
  if (!o) return null;
  const rice = o.head + o.broken;
  const total = rice + o.bran + o.husk + o.loss;
  const pct = (v: number) => (v / input) * 100;
  return { input, rice, total, unexplained: input - total,
    yield: { rice: pct(rice), head: pct(o.head), broken: pct(o.broken), bran: pct(o.bran), husk: pct(o.husk), loss: pct(o.loss) } };
}

/** Own paddy: by-products at their set price, head rice carries the rest. */
export function costSplit(x: Batch) {
  if (x.owner !== "OWN" || !x.out || !x.costPerTin) return null;
  const paddy = x.tins * x.costPerTin;
  const broken = x.out.broken * BYPRODUCT_PRICE.broken, bran = x.out.bran * BYPRODUCT_PRICE.bran, husk = x.out.husk * BYPRODUCT_PRICE.husk;
  const rice = paddy - broken - bran - husk;
  return { paddy, broken, bran, husk, rice, perKg: rice / x.out.head, perBag: (rice / x.out.head) * BAG_KG };
}

/** Customer paddy held for milling, one row per customer. */
export const CUSTOMERS = [
  { name: "ဒေါ်လှမြင့်", received: 346, milled: 191, inStore: 155, riceDueKg: 0, riceReturnedKg: 2010, feeDue: 0, feePaid: 171900, status: "pending" },
  { name: "ဦးသန်းဌေး", received: 74, milled: 74, inStore: 0, riceDueKg: 760, riceReturnedKg: 0, feeDue: 66600, feePaid: 0, status: "produced" },
  { name: "ဦးစိုးလင်း", received: 210, milled: 210, inStore: 0, riceDueKg: 600, riceReturnedKg: 2100, feeDue: 0, feePaid: 189000, status: "partReturned" },
  { name: "ဒေါ်ခင်စန်း", received: 88, milled: 88, inStore: 0, riceDueKg: 0, riceReturnedKg: 1120, feeDue: 0, feePaid: 79200, status: "completed" },
];

/** Where each building stands on the mill model, as [x, y, z] in the model's own units (the image is 132
 * wide); the factory view projects them for the angle it is turned to. Taken from the owner's demo render. */
export const STATIONS: { key: string; p: [number, number, number]; stages: Stage[] }[] = [
  { key: "weigh", p: [-21, -14, 2], stages: ["WEIGH_IN"] },
  { key: "paddy", p: [-26, 12, 8], stages: ["PADDY_STORE"] },
  { key: "mill", p: [-2, 10, 14], stages: ["MILLING", "REVIEW"] },
  { key: "pack", p: [27, 6, 7], stages: ["READY_TO_PACK"] },
  { key: "dispatch", p: [8, -22, 2], stages: ["DISPATCHED"] },
  { key: "dryer", p: [18, 22, 11], stages: ["DRYING", "READY_TO_MILL"] },
  { key: "rice", p: [26, -16, 7], stages: ["PACKED"] },
];

/** Today against plan; riceKgToday is filled from OUTPUT_TODAY below, so every screen shows the same figure. */
export const TODAY = { targetBags: 280, riceKgToday: 0 };

/**
 * Each process numbers its own lots: paddy bought (PUR) or brought by a
 * customer (CUS), the dryer load (DRY), the milling batch (MIL) and the
 * finished rice (FG). shortcut: one lot per step sharing the milling batch's
 * running number; real lots get their own series, and two purchase lots can
 * go into one milling batch.
 */
export type LotKind = "pur" | "cus" | "dry" | "mil" | "fg";
const PREFIX: Record<LotKind, string> = { pur: "PUR", cus: "CUS", dry: "DRY", mil: "MIL", fg: "FG" };
export const lotNo = (kind: LotKind, no: string) => no.replace(/^MIL/, PREFIX[kind]);
export const paddyLot = (b: Batch): LotKind => (b.owner === "OWN" ? "pur" : "cus");
const STAGE_LOT: Record<Stage, LotKind | "paddy"> = {
  WEIGH_IN: "paddy", PADDY_STORE: "paddy", DRYING: "dry", READY_TO_MILL: "dry", MILLING: "mil", REVIEW: "mil",
  READY_TO_PACK: "fg", PACKED: "fg", DISPATCHED: "fg",
};
/** The lot the batch's paddy or rice is in now. */
export function stageLot(b: Batch) {
  const k = STAGE_LOT[b.stage], kind = k === "paddy" ? paddyLot(b) : k;
  return { kind, no: lotNo(kind, b.no) };
}

/** Paddy lots in the store, as the drying and milling forms pick them; owner null is the mill's own (sample). */
export function paddyLots() {
  return BATCHES.filter((b) => ["WEIGH_IN", "PADDY_STORE", "READY_TO_MILL"].includes(b.stage)).map((b) => {
    const kg = b.dryKg ?? b.paddyKg;
    return {
      no: lotNo(b.dryKg ? "dry" : paddyLot(b), b.no), owner: b.customer ?? null, variety: b.variety, kg,
      moisture: b.dryKg ? 14 : b.moisture, costPerKg: b.costPerTin ? Math.round((b.costPerTin * b.tins) / kg) : 0,
    };
  });
}
/** Milling batches on a line now, for the output form (sample). */
export function runningBatches() {
  return BATCHES.filter((b) => b.stage === "MILLING").map((b) => ({
    no: b.no, owner: b.customer ?? null, variety: b.variety, tins: b.tins, kg: b.dryKg ?? b.paddyKg, costPerTin: b.costPerTin ?? 0,
  }));
}
export const SUPPLIERS = [...new Set(BATCHES.flatMap((b) => (b.supplier ? [b.supplier] : [])))];
export const DRYERS = ["DRYER-01", "DRYER-02", "SUN-A"];
/** The running number the four lot series share next in this preview. */
export const NEXT_SEQ = `2026-${String(Math.max(...BATCHES.map((b) => Number(b.no.slice(-3)))) + 1).padStart(3, "0")}`;

/** What the factory view shows at each station. */
export function factoryStations() {
  return STATIONS.map((st) => ({
    key: st.key, p: st.p,
    batches: BATCHES.filter((x) => st.stages.includes(x.stage)).map((x) => {
      const bal = balance(x);
      return {
        no: x.no, lot: stageLot(x), stage: x.stage, variety: x.variety, attn: x.stage === "REVIEW", customer: x.customer ?? null,
        tins: x.tins, kg: x.dryKg ?? x.paddyKg, moisture: x.moisture, riceKg: bal ? bal.rice : null, recovery: bal ? Math.round(bal.yield.rice) : null,
      };
    }),
  }));
}

export function factoryFigures() {
  const today = BATCHES.filter((x) => x.date === "2026-12-17");
  const done = BATCHES.map(balance).filter(Boolean) as NonNullable<ReturnType<typeof balance>>[];
  const out = BATCHES.filter((x) => x.out);
  return {
    targetBags: TODAY.targetBags, doneBags: Math.round(TODAY.riceKgToday / BAG_KG),
    paddyTins: today.reduce((s, x) => s + x.tins, 0), paddyKg: today.reduce((s, x) => s + x.paddyKg, 0),
    millingIncome: CUSTOMERS.reduce((s, c) => s + c.feePaid, 0),
    brokenKg: out.reduce((s, x) => s + x.out!.broken, 0), branKg: out.reduce((s, x) => s + x.out!.bran, 0),
    recovery: done.reduce((s, x) => s + x.rice, 0) / done.reduce((s, x) => s + x.input, 0) * 100,
    review: BATCHES.filter((x) => x.stage === "REVIEW").length,
  };
}

// ------------------------------------------------------------ chart samples
/** Repeatable jitter, so the sample charts look the same on every load. */
const jit = (i: number) => { const x = Math.sin(i * 12.9898) * 43758.5453; return x - Math.floor(x) - 0.5; };

/** Rice recovery of every batch, last 30 days (about four a day): a slow climb, one bad paddy lot around day 10. */
export const RECOVERY_30D = Array.from({ length: 120 }, (_, i) =>
  +(61.6 + i * 0.012 + Math.sin(i / 9) * 0.5 + jit(i) * 1.1 - (i >= 36 && i <= 44 ? 2.4 * Math.sin(((i - 36) / 8) * Math.PI) : 0)).toFixed(2));
export const RECOVERY_TARGET = 62.5;

/** Rice off the line today, kg per 15 minutes from 06:00 to 21:00, and what each 3-hour block was planned at. */
export const OUTPUT_TODAY = Array.from({ length: 60 }, (_, i) => Math.max(40, Math.round(125 + Math.sin(i / 5) * 22 + jit(i + 7) * 36 - (i >= 26 && i < 31 ? 70 : 0))));
TODAY.riceKgToday = OUTPUT_TODAY.reduce((a, v) => a + v, 0);
export const OUTPUT_BLOCKS = [
  { from: "06:00", plan: 1500 }, { from: "09:00", plan: 1450 }, { from: "12:00", plan: 1450 }, { from: "15:00", plan: 1500 }, { from: "18:00", plan: 1300 },
];

/** Moisture read every 5 minutes while a batch dries, ending at its recorded moisture. */
export function dryingCurve(x: Batch) {
  if (!x.dryKg) return null;
  const start = x.moisture + 4.2, n = 14;
  return Array.from({ length: n }, (_, i) => +(x.moisture + (start - x.moisture) * Math.exp(-i / 4) + jit(i + x.tins) * 0.12).toFixed(2));
}

/**
 * What the factory view's live cards start from (sample). The page then moves
 * them on a timer to show how they will look when readings come in.
 * shortcut: simulated ticks in the browser; the real module pushes scale,
 * meter and output readings instead.
 */
export function factoryLive() {
  const f = factoryFigures();
  const today = BATCHES.filter((x) => x.date === "2026-12-17");
  // Weigh-in moisture through the day (06:00 to 17:00, one reading an hour).
  const moisture = Array.from({ length: 12 }, (_, i) => +(18.2 - i * 0.16 + jit(i + 3) * 0.9).toFixed(1));
  // Paddy weighed in so far, hour by hour, ending at today's total.
  const tins = Array.from({ length: 12 }, (_, i) => Math.round(f.paddyTins * Math.min(1, (i + 1) / 12 + jit(i + 11) * 0.06)));
  tins[11] = f.paddyTins;
  // Rice bagged, the 11 days before today, then today so far.
  const bags = Array.from({ length: 12 }, (_, i) => ({
    date: `2026-12-${String(6 + i).padStart(2, "0")}`,
    bags: i === 11 ? f.doneBags : Math.round(TODAY.targetBags * (0.9 + jit(i + 21) * 0.24) - (i === 4 ? 70 : 0)),
  }));
  const mix = new Map<string, number>();
  for (const x of BATCHES) mix.set(x.variety, (mix.get(x.variety) ?? 0) + x.tins);
  return {
    moisture, tins, trucks: today.length,
    dryers: DRYERS.map((name, i) => ({ name, p: [0.72, 0.35, 0][i] ?? 0 })), dryHours: 7,
    recovery: +f.recovery.toFixed(1), target: RECOVERY_TARGET, targetBags: f.targetBags, bags,
    mix: [...mix].sort((a, b) => b[1] - a[1]).map(([variety, t]) => ({ variety, tins: t })),
  };
}
export type FactoryLive = ReturnType<typeof factoryLive>;

/** The bags chart's days with their names in the reader's language, named on the server. */
export function namedDays(bags: { date: string; bags: number }[], dateLocale: string) {
  return bags.map((d) => {
    const at = new Date(`${d.date}T00:00:00Z`);
    return { ...d, short: at.toLocaleDateString(dateLocale, { timeZone: "UTC", day: "numeric" }),
      long: at.toLocaleDateString(dateLocale, { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }) };
  });
}

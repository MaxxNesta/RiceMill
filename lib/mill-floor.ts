import { getTranslations } from "next-intl/server";
import { sql } from "./db";
import {
  batchFees, batchOutputs, dryBills, dryingHistory, farmerSales, freeSources, localNow, millingHistory, paddyBills, packProgress, packText, packingHistory, toPack,
  type BatchFees, type Bill, type DryingRecord, type MillingRecord, type OutputLine, type Packable,
} from "./mill-batches";
import { customerPaddy, millMasters, tollRule, type CustomerPaddy } from "./paddy";
import { STEP_LANE, type Lane } from "./mill-lanes";
import { BACK_KEYS, type BackKey, type TollRule } from "./toll-rules";

/**
 * The mill floor (/production): one card for each lot or batch still on its
 * way through the mill, with everything its side panel shows. All of it is
 * worked out from the batch rows and the documents they posted; nothing is
 * kept for the board.
 */

export type FloorStage = "waiting" | "inDryer" | "toPlan" | "toMill" | "inMill" | "toPack" | "toHandBack" | "toCollect";
export type StepState = "done" | "skip" | "now" | "next";
export type FloorStep = { key: string; lane: Lane; state: StepState; fact: string; at: string };
/** The next job. A form opens in the panel; a page opens by its address. */
export type FloorJob =
  | { do: "load"; own: boolean; id: string; maxKg: number; kgPerTin: number }
  | { do: "unload"; id: string; kg: number; moistureIn: number }
  | { do: "plan"; dryingId: string; kg: number }
  | { do: "pack"; batchId: string; items: Packable["items"] }
  | { do: "handBack"; cust: Pick<CustomerPaddy, "id" | "name" | "due">; bagKg: Record<BackKey, number> }
  | { do: "open"; href: string };
export type FloorRow = { k: string; v: string; strong?: boolean };
export type PayStatus = "paid" | "part" | "unpaid" | "kind" | "later";
export type Pay = {
  kind: "fee" | "paddy"; status: PayStatus; billed: number; kept: number; paid: number; due: number; open: number; href: string | null;
  /** A farmer who sold the mill paddy from their lots: what the mill paid them and still owes them, against their fee. */
  sold: { paid: number; due: number } | null;
  /** A farmer's bills one by one: drying, billed at unloading (rm0012), then milling. Their sum is `billed`. */
  bills: { kind: "dry" | "mill"; no: string; amount: number; href: string }[];
};

export type FloorCard = {
  key: string;
  /** Every number this paddy goes by, so a new number still finds its card. */
  nos: string[];
  no: string; own: boolean; who: string; variety: string;
  stage: FloorStage; lane: Lane; running: boolean;
  /** Kilograms, except on a card whose rice is all given back: there it is the MMK still to collect. */
  kg: number; tins: number | null; unit: "paddy" | "loose" | "owed" | "fee";
  /** What the customer still owes on all their fee invoices, while their rice goes back. */
  due: { mmk: number; href: string | null } | null;
  at: number; steps: FloorStep[]; job: FloorJob;
  cancel: { kind: "drying" | "milling"; id: string } | null;
  facts: FloorRow[]; money: FloorRow[]; moneyNote: string | null;
  /**
   * Where the money stands. fee: a farmer's batch, its fee bill (later: billed
   * at milling). paddy: the mill's own, what it owes the farmers it bought the
   * variety from. Null for whoever may not see it.
   */
  pay: Pay | null;
  links: { label: string; href: string }[];
  history: { at: string; name: string; text: string }[];
};

const LANE: Record<FloorStage, Lane> = {
  waiting: "intake", inDryer: "drying", toPlan: "drying", toMill: "milling", inMill: "milling", toPack: "packing", toHandBack: "dispatch", toCollect: "dispatch",
};
const nf = (v: number) => Math.round(v).toLocaleString("en-US");
const ORDER = ["head", "broken", "bran", "husk"];
const byProduct = (l: OutputLine) => !l.product?.startsWith("head");

/**
 * `takesFees`: this person may receive money. For anyone else a card is finished once the rice is given back.
 * `seeFees`: this person may see what customers are billed and owe (sales.view); for anyone else those stay off the cards.
 * `seeBills`: this person may see what the mill owes for paddy it bought (purchase.view).
 */
export async function millFloor(co: string, my: boolean, seeCost: boolean, takesFees: boolean, seeFees: boolean, seeBills: boolean): Promise<FloorCard[]> {
  const [t, free, loads, batches, loose, packs, customers, fees, rule, masters, bills, sales, dried] = await Promise.all([
    getTranslations("mill"), freeSources(sql, co, my), dryingHistory(co, my), millingHistory(co, my), packProgress(sql, co, my),
    packingHistory(co, my), customerPaddy(co, my), batchFees(co), tollRule(co), millMasters(co, my),
    seeBills ? paddyBills(co, my) : Promise.resolve(new Map<string, { paid: number; due: number; open: number }>()),
    seeBills ? farmerSales(co) : Promise.resolve(new Map<string, { paid: number; due: number }>()),
    seeFees ? dryBills(co) : Promise.resolve(new Map<string, Bill>()),
  ]);
  const now = localNow().replace("T", " ");
  const kg = (v: number) => `${nf(v)} ${t("unit.kg")}`, mmk = (v: number) => `${nf(v)} ${t("unit.mmk")}`;
  const dryer = (code: string) => (t.has(`dryerName.${code}`) ? t(`dryerName.${code}`) : code);
  const when = (s: string | null | undefined) => {
    if (!s) return "";
    const day = new Date(`${s.slice(0, 10)}T00:00:00Z`).toLocaleDateString(my ? "my-MM-u-nu-latn" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
    return s.length > 10 ? `${day}, ${s.slice(11, 16)}` : day;
  };
  const lots = new Map(customers.flatMap((c) => c.lots.map((l) => [l.no, l] as const)));
  const loadOf = new Map(loads.map((d) => [d.no, d]));
  // What each milled batch still has to bag; a batch every product of which is bagged or left loose is not here.
  const looseOf = new Map<string, Packable>();
  for (const [batchId, p] of loose) {
    const items = p.lines.filter(toPack).map(({ itemId, name, looseKg }) => ({ itemId, name, looseKg }));
    if (items.length) looseOf.set(batchId, { batchId, batchNo: p.batchNo, items });
  }
  const owed = new Map(customers.map((c) => [c.id, c]));
  const costOf = new Map(masters.varieties.map((v) => [v.name, v.costPerKg]));
  const backBag = Object.fromEntries(BACK_KEYS.map((k) => [k, masters.products[k]?.bagKg ?? 0])) as Record<BackKey, number>;
  const nameOf = (label: string) => label.slice(0, label.lastIndexOf(", "));

  const handing = new Set<string>();
  const open = [...batches].sort((a, z) => (z.closedAt ?? "").localeCompare(a.closedAt ?? "")).flatMap((b): { b: MillingRecord; stage: FloorStage }[] => {
    if (b.status === "cancelled") return [];
    // Nobody records the moment a run starts, so it counts as running from its planned start.
    if (b.status === "planned") return [{ b, stage: b.startsAt <= now ? "inMill" : "toMill" }];
    if (b.own) return looseOf.has(b.id) ? [{ b, stage: "toPack" }] : [];
    // Hand-backs are recorded per customer, not per batch: one card a customer, on their latest batch,
    // until the rice is given back and then until the fee is collected.
    const cust = b.customerId ? owed.get(b.customerId) : undefined;
    if (!cust || handing.has(cust.id)) return [];
    const stage = cust.riceDueKg > 0 ? "toHandBack" : cust.feeDue > 0 && takesFees ? "toCollect" : null;
    if (!stage) return [];
    handing.add(cust.id);
    return [{ b, stage }];
  });
  const outputs = await batchOutputs(co, my, open.filter((x) => x.b.status === "milled").map((x) => x.b));

  type Road = { own: boolean; who: string; variety: string; lotNo: string | null; kg: number; tins: number | null; load?: DryingRecord; b?: MillingRecord };
  /** What each step says, and when it happened. */
  const told = (x: Road): Record<string, { fact: string; at: string }> => {
    const lot = x.lotNo ? lots.get(x.lotNo) : undefined, d = x.load, b = x.b;
    const packed = b ? packs.filter((p) => p.batchNo === b.no) : [];
    const paddy = b ? b.dryKg ?? b.kg : 0;
    const cust = b?.closedAt && b.customerId ? owed.get(b.customerId) : undefined;
    return {
      weigh: x.own ? { fact: t("floor.fromStore", { kg: nf(x.kg) }), at: "" }
        : { fact: lot ? t("floor.brought", { tins: nf(lot.tins), kg: nf(lot.kg) }) : kg(x.kg), at: when(lot?.receivedOn) },
      drying: d ? (d.dryKg
          ? { fact: t("floor.dried", { kg: nf(d.dryKg), dryer: dryer(d.dryer), m: d.moistureOut ?? "" }), at: when(d.endedAt) }
          : { fact: t("floor.inDryer", { dryer: dryer(d.dryer), m: d.moistureIn }), at: when(d.startedAt) })
        : { fact: b ? t("stepx.noDry") : t("floor.nextStep"), at: "" },
      milling: !b ? { fact: t(d?.dryKg ? "floor.nextStep" : "step.notYet"), at: "" }
        : b.riceKg != null && b.closedAt ? { fact: t("stepx.milled", { rice: nf(b.riceKg), pct: ((b.riceKg / paddy) * 100).toFixed(1) }), at: when(b.closedAt) }
        : { fact: `${t(b.startsAt <= now ? "floor.onLine" : "floor.plannedOn", { line: t("lineName", { n: b.line }) })}${b.operator ? ` ${b.operator}.` : ""}`, at: when(b.startsAt) },
      packing: b?.closedAt ? { fact: packText(t as unknown as (k: string, v: Record<string, string>) => string, loose.get(b.id)?.lines ?? []), at: when(packed[0]?.date) } : { fact: t("step.notYet"), at: "" },
      dispatch: { fact: t("step.notYet"), at: "" },
      handBack: { fact: !cust ? t("step.notYet") : cust.riceDueKg > 0 ? t("floor.owed", { kg: nf(cust.riceDueKg), name: x.who }) : t("floor.allBack", { name: x.who }), at: "" },
      fee: { fact: !cust ? t("floor.billLater") : cust.feeDue > 0 ? t("floor.feeOwed", { v: nf(cust.feeDue) }) : t("floor.feePaid"), at: "" },
    };
  };
  const road = (x: Road, at: number, skipDry = false): FloorStep[] => {
    const say = told(x);
    // A customer may pay before the rice goes back.
    const paid = !!x.b?.closedAt && (owed.get(x.b.customerId ?? "")?.feeDue ?? 0) <= 0;
    // The mill's own rice is packed and sold; a customer's goes back to them, and they pay the fee.
    return (x.own ? ["weigh", "drying", "milling", "packing", "dispatch"] : ["weigh", "drying", "milling", "handBack", "fee"]).map((key, i) => ({
      key, lane: STEP_LANE[key], ...say[key],
      state: key === "fee" && paid ? "done" : i < at ? (key === "drying" && skipDry ? "skip" : "done") : i === at ? "now" : "next",
    }));
  };
  /** Newest first: only what has a time. */
  const history = (steps: FloorStep[], x: Road) => [
    ...steps.filter((s) => s.at && s.key !== "packing" && s.state !== "next")
      .map((s) => ({ at: s.at, name: t(s.key === "handBack" ? "floor.handBack" : `track.${s.key}`), text: s.fact })),
    ...[...packs].reverse().filter((p) => x.b && p.batchNo === x.b.no)
      .map((p) => ({ at: when(p.date), name: t("track.packing"), text: p.part ? `${p.no}: ${nf(p.kg)} ${t("unit.kg")}, ${p.size}` : `${p.no}: ${t("batch.event.packed", { v: nf(p.bags) })}, ${p.size}` })),
  ].reverse();

  const facts = (x: Road, out: OutputLine[] = []): FloorRow[] => {
    const d = x.load, b = x.b, paddy = b ? b.dryKg ?? b.kg : 0;
    return [
      { k: t("batch.paddyIn"), v: `${kg(x.kg)}${x.tins ? ` (${nf(x.tins)} ${t("unit.tins")})` : ""}` },
      ...(d?.dryKg ? [{ k: t("floor.afterDrying"), v: kg(d.dryKg) }] : []),
      ...(d ? [{ k: t("rec.moisture"), v: d.moistureOut != null ? t("floor.moistFromTo", { a: d.moistureIn, b: d.moistureOut }) : `${d.moistureIn}%` }] : []),
      ...(b ? [{ k: t("plan.line"), v: `${t("lineName", { n: b.line })}, ${t(`plan.${b.shift}`)}${b.operator ? `, ${b.operator}` : ""}` }] : []),
      // Rice first, then broken rice, then bran.
      ...[...out].sort((a, z) => ORDER.findIndex((o) => a.product?.startsWith(o)) - ORDER.findIndex((o) => z.product?.startsWith(o))).map((l) => ({ k: l.name ?? t(`pname.${l.product}`), v: kg(l.kg) })),
      ...(b?.riceKg != null ? [{ k: t("prod.recovery"), v: `${((b.riceKg / paddy) * 100).toFixed(1)}%` }] : []),
      ...(b?.closedAt && !x.own ? [{ k: t("floor.owedAll", { name: x.who }), v: kg(owed.get(b.customerId ?? "")?.riceDueKg ?? 0), strong: true }] : []),
    ];
  };

  const FEES = ["drying", "milling", "labour"] as const;
  /** The three fees before the batch is milled: by the rule, as far as they are known. */
  const expected = (x: Road, tins: number, pooled: boolean): FloorRow[] => FEES.map((f) => {
    const rate = { drying: rule.dryingFee, milling: rule.rate, labour: rule.labourFee }[f];
    const v = !rate ? t("floor.notSet")
      : f === "milling" && rule.basis !== "paddyTin" ? t(`floor.per.${rule.basis}`, { v: nf(rate) })
      : f === "drying" && x.b && !x.load ? t("floor.notDried")
      : pooled || (f === "drying" && !x.load) ? t("floor.per.paddyTin", { v: nf(rate) })
      : t("floor.about", { v: nf(roundKs(rule, tins * rate)) });
    return { k: t(`fee.line.${f}`), v };
  });
  const money = (x: Road, tins: number, out: OutputLine[], pooled = false): Pick<FloorCard, "money" | "moneyNote"> => {
    const f: BatchFees | undefined = x.b && fees.get(x.b.id);
    // A farmer's load billed for drying as it came out: that bill is the drying line, the milling bill has none.
    const d = !x.own && x.load ? dried.get(x.load.no) : undefined;
    const feeRows: FloorRow[] = f ? FEES.map((k) => ({ k: t(`fee.line.${k}`), v: mmk(f[k] + (k === "drying" ? d?.amount ?? 0 : 0)) })) : [];
    if (!x.own && !seeFees) return { money: [], moneyNote: null };
    if (!x.own) return f ? {
      money: [...feeRows, ...(f.kept ? [{ k: t("floor.kept"), v: mmk(f.kept) }] : []), { k: t("floor.paid"), v: mmk(f.paid + (d?.paid ?? 0)) },
        { k: t("floor.toCollect"), v: mmk(f.due + (d?.due ?? 0)), strong: true }],
      moneyNote: null,
    } : {
      money: expected(x, tins, pooled).map((r) => (d && r.k === t("fee.line.drying") ? { k: r.k, v: mmk(d.amount) } : r)),
      moneyNote: t(d ? "floor.pay.millLater" : "floor.billLater"),
    };
    const milled = !!x.b?.closedAt;
    const cost = milled ? out.reduce((s, l) => s + (l.value ?? 0), 0) : x.kg * (costOf.get(x.variety) ?? 0);
    const by = out.filter(byProduct).reduce((s, l) => s + (l.value ?? 0), 0);
    const all = f ? f.drying + f.milling + f.labour : 0;
    return {
      money: [
        ...(seeCost ? [{ k: t("floor.paddyCost"), v: mmk(cost) }] : []),
        ...(seeCost && by ? [{ k: t("floor.lessBy"), v: `− ${mmk(by)}` }] : []),
        ...(milled ? feeRows : expected(x, tins, pooled)),
        ...(seeCost && milled && x.b?.riceKg ? [{ k: t(f ? "floor.riceCostFees" : "floor.riceCost"), v: mmk((cost - by + all) / x.b.riceKg), strong: true }] : []),
      ],
      moneyNote: t("floor.ownFees"),
    };
  };

  const statusOf = (billed: number, paid: number, due: number, kept: number): PayStatus =>
    billed <= 0.5 ? (kept > 0 ? "kind" : "paid") : due <= 0.5 ? "paid" : paid > 0.5 ? "part" : "unpaid";
  const pay = (x: Road): Pay | null => {
    if (!x.own) {
      if (!seeFees) return null;
      const farmer = x.b?.customerId ?? (x.lotNo ? lots.get(x.lotNo)?.customerId : undefined);
      const sold = (farmer && sales.get(farmer)) || null;
      const f = x.b && fees.get(x.b.id), d = x.load ? dried.get(x.load.no) : undefined;
      const list: Pay["bills"] = [
        ...(d ? [{ kind: "dry" as const, no: d.no, amount: d.amount, href: `/documents/${d.id}` }] : []),
        ...(f?.invoice ? [{ kind: "mill" as const, no: f.invoice.no, amount: f.paid + f.due, href: `/documents/${f.invoice.id}` }] : []),
      ];
      if (!f && !d) return { kind: "fee", status: "later", billed: 0, kept: 0, paid: 0, due: 0, open: 0, href: null, sold, bills: [] };
      const paid = (f?.paid ?? 0) + (d?.paid ?? 0), due = (f?.due ?? 0) + (d?.due ?? 0), kept = f?.kept ?? 0;
      return { kind: "fee", status: statusOf(paid + due, paid, due, kept), billed: paid + due, kept, paid, due, open: 0, href: list.length === 1 ? list[0].href : null, sold, bills: list };
    }
    const p = seeBills ? bills.get(x.variety) : undefined;
    if (!p) return null;
    return { kind: "paddy", status: statusOf(p.paid + p.due, p.paid, p.due, 0), billed: p.paid + p.due, kept: 0, paid: p.paid, due: p.due, open: p.open, href: "/purchases/invoices", sold: null, bills: [] };
  };
  const card = (stage: FloorStage, x: Road, at: number, tins: number, extra: Pick<FloorCard, "key" | "nos" | "no" | "job" | "cancel" | "links"> & { due?: FloorCard["due"]; amount: number; unit: FloorCard["unit"]; pooled?: boolean }): FloorCard => {
    const { amount, unit, pooled, ...rest } = extra, out = (x.b && outputs.get(x.b.id)) ?? [];
    const steps = road(x, at, !!x.b && !x.load);
    return {
      due: null, ...rest, own: x.own, who: x.own ? "" : x.who, variety: x.variety, stage, lane: LANE[stage], running: stage === "inDryer" || stage === "inMill",
      kg: amount, tins: x.tins, unit, at, steps, facts: facts(x, out), ...money(x, tins, out, pooled), pay: pay(x), history: history(steps, x),
    };
  };
  const lotLink = (no: string | null) => (no ? [{ label: no, href: `/production/intake/history?q=${encodeURIComponent(no)}` }] : []);

  return [
    // Weighed in and free: the mill's own by variety (its paddy is pooled), each customer lot's tins not yet set aside.
    ...free.map((s) => {
      const amount = s.own ? s.freeKg : s.freeTins * s.kgPerTin, no = s.own ? s.variety : s.lotNo;
      return card("waiting", { own: s.own, who: s.own ? "" : s.customer, variety: s.variety, lotNo: s.own ? null : s.lotNo, kg: amount, tins: s.own ? null : s.freeTins }, 1,
        amount / s.kgPerTin, {
          key: s.own ? `own:${s.itemId}` : `lot:${s.lotId}`, nos: [no], no, amount, unit: "paddy", pooled: s.own, cancel: null,
          job: { do: "load", own: s.own, id: s.own ? s.itemId : s.lotId, maxKg: amount, kgPerTin: s.kgPerTin },
          links: s.own ? [{ label: t("rec.intake"), href: `/production/intake/history?q=${encodeURIComponent(s.variety)}` }] : lotLink(s.lotNo),
        });
    }),
    ...loads.filter((d) => d.status === "drying" || d.status === "dried").sort((a, b) => a.startedAt.localeCompare(b.startedAt)).map((d) => {
      const dry = d.dryKg != null;
      return card(dry ? "toPlan" : "inDryer", { own: d.own, who: d.own ? "" : nameOf(d.label), variety: d.variety, lotNo: d.lotNo, kg: d.kg, tins: d.tins, load: d }, dry ? 2 : 1,
        d.tins ?? d.kg / d.kgPerTin, {
          key: d.id, nos: [d.no, d.lotNo ?? ""], no: d.lotNo ?? d.no, amount: d.dryKg ?? d.kg, unit: "paddy", cancel: { kind: "drying", id: d.id },
          job: dry ? { do: "plan", dryingId: d.id, kg: d.dryKg! } : { do: "unload", id: d.id, kg: d.kg, moistureIn: d.moistureIn },
          links: [...lotLink(d.lotNo), { label: d.no, href: `/production/drying/history?q=${encodeURIComponent(d.no)}` }],
        });
    }),
    ...open.sort((a, b) => a.b.startsAt.localeCompare(b.b.startsAt)).map(({ b, stage }) => {
      const left = looseOf.get(b.id), planned = b.status === "planned";
      const cust = b.status === "milled" && b.customerId ? owed.get(b.customerId) : undefined, bill = fees.get(b.id);
      // The page that receives money against an invoice: this batch's bill when it is the only one unpaid.
      const collect = cust && `/receivables/receive?partner=${cust.id}${bill?.invoice && Math.abs(bill.due - cust.feeDue) < 1 ? `&invoice=${bill.invoice.id}` : ""}`;
      const looseKg = left?.items.reduce((s, i) => s + i.looseKg, 0) ?? 0;
      return card(stage, { own: b.own, who: b.own ? "" : nameOf(b.label), variety: b.variety, lotNo: b.lotNo, kg: b.kg, tins: b.tins, b, load: b.dryNo ? loadOf.get(b.dryNo) : undefined },
        planned ? 2 : stage === "toCollect" ? 4 : 3, b.tins ?? b.kg / b.kgPerTin, {
          key: b.id, nos: [b.no, b.dryNo ?? "", b.lotNo ?? ""], no: b.lotNo ?? b.no,
          amount: stage === "toPack" ? looseKg : stage === "toHandBack" ? cust!.riceDueKg : stage === "toCollect" ? cust!.feeDue : b.dryKg ?? b.kg,
          unit: stage === "toPack" ? "loose" : stage === "toHandBack" ? "owed" : stage === "toCollect" ? "fee" : "paddy",
          due: stage === "toHandBack" && seeFees && cust!.feeDue > 0 ? { mmk: cust!.feeDue, href: takesFees ? collect! : null } : null,
          cancel: planned ? { kind: "milling", id: b.id } : null,
          job: planned ? { do: "open", href: `/production/output?batch=${encodeURIComponent(b.no)}` }
            : left ? { do: "pack", batchId: b.id, items: left.items }
            : stage === "toCollect" ? { do: "open", href: collect! }
            : { do: "handBack", cust: { id: cust!.id, name: cust!.name, due: cust!.due }, bagKg: backBag },
          links: [...lotLink(b.lotNo), ...(b.dryNo ? [{ label: b.dryNo, href: `/production/drying/history?q=${encodeURIComponent(b.dryNo)}` }] : []),
            { label: b.no, href: `/production/${b.no}` }, ...(b.docId ? [{ label: b.docNo ?? "", href: `/documents/${b.docId}` }] : []),
            ...(b.customerId ? [{ label: t("cust.title"), href: `/production/customers?customer=${b.customerId}` }] : [])],
        });
    }),
  ];
}

const roundKs = (r: TollRule, ks: number) => Math.round(ks / r.roundKs) * r.roundKs;

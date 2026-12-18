import { sql, DISPLAY_TZ } from "./db";
import { customerPaddy } from "./paddy";
import { BAG_KG, DRYERS, RECOVERY_TARGET, dryingOnFloor, freeSources, intakeHistory, looseRice, millingHistory, openMilling } from "./mill-batches";

/**
 * The factory view's figures, all read from the records: each station's
 * batches, today's intake and moisture, the dryers, rice recovery, the
 * paddy mix and bags packed a day. Nothing is stored or simulated here.
 */

export type FxRow = {
  key: string; no: string; href: string; kind: "pur" | "cus" | "dry" | "mil" | "fg";
  /** mill.fx.* */
  status: string;
  variety: string;
  /** null: the mill's own; a name: the customer's; undefined: a product, no owner line. */
  customer?: string | null;
  kg: number; tins: number | null; moisture: number | null; riceKg: number | null; recovery: number | null;
};
export type FxStation = { key: string; p: [number, number, number]; rows: FxRow[] };

/** Where each building stands on the mill model, as [x, y, z] in the model's own units (the image is 132 wide). */
const STATIONS: { key: string; p: [number, number, number] }[] = [
  { key: "weigh", p: [-21, -14, 2] },
  { key: "paddy", p: [-26, 12, 8] },
  { key: "mill", p: [-2, 10, 14] },
  { key: "pack", p: [27, 6, 7] },
  { key: "dispatch", p: [8, -22, 2] },
  { key: "dryer", p: [18, 22, 11] },
  { key: "rice", p: [26, -16, 7] },
];

const DAYS = 12;
/** A date on the mill's clock, n days back from today. */
const dayAgo = (n: number) => new Date(Date.now() - n * 864e5).toLocaleDateString("sv-SE", { timeZone: DISPLAY_TZ });

export async function factoryData(co: string, my: boolean) {
  const today = dayAgo(0), from30 = dayAgo(30);
  const [intake, free, floor, open, loose, milled, customers, onHand, readings, packed, orders, delivered] = await Promise.all([
    intakeHistory(co, my), freeSources(sql, co, my), dryingOnFloor(co, my), openMilling(co, my),
    looseRice(sql, co, my), millingHistory(co, my), customerPaddy(co, my),
    sql`select i.id, i.code, i.name, i.name_my, sum(s.qty_on_hand)::float as kg
          from v_stock_on_hand s join item i on i.id = s.item_id
          join item_group g on g.id = i.item_group_id and g.code in ('RC', 'BP')
         where s.company_id = ${co} group by i.id having sum(s.qty_on_hand) > 0 order by i.code`,
    // Moisture read today: customers' paddy at the gate, and every load put in a dryer.
    sql`select m::float from (
          select moisture as m, created_at as at from customer_paddy_lot where company_id = ${co} and received_on = ${today}
          union all
          select moisture_in, started_at from drying_batch
           where company_id = ${co} and cancelled_at is null and (started_at at time zone ${DISPLAY_TZ})::date = ${today}
        ) r order by at`,
    sql`select to_char(packed_on, 'YYYY-MM-DD') as date, sum(bags)::int as bags from packing_lot
         where company_id = ${co} and packed_on > ${dayAgo(DAYS)} group by packed_on`,
    // Buyers' rice still to load: what open sales orders have not had delivered, per order and product.
    sql`select o.id, o.doc_no, p.name as buyer, v.item_id, v.outstanding::float as kg
          from v_order_outstanding v join document o on o.id = v.order_id
          join item i on i.id = v.item_id join item_group g on g.id = i.item_group_id and g.code in ('RC', 'BP')
          left join business_partner p on p.id = o.partner_id
         where v.company_id = ${co} and v.doc_type = 'SALES_ORDER' and v.outstanding > 0
         order by o.due_date nulls last, o.doc_no`,
    sql`select d.id, d.doc_no, p.name as buyer, sum(l.base_qty)::float as kg
          from document d join document_line l on l.document_id = d.id
          join item i on i.id = l.item_id join item_group g on g.id = i.item_group_id and g.code in ('RC', 'BP')
          left join business_partner p on p.id = d.partner_id
         where d.company_id = ${co} and d.doc_type = 'DELIVERY' and d.status = 'POSTED' and d.doc_date = ${today}
           and d.reversed_by_document_id is null and d.reverses_document_id is null
         group by d.id, p.name order by d.doc_no`,
  ]);

  const orderKg = new Map<string, { no: string; buyer: string; kg: number }>();
  for (const o of orders) {
    const x = orderKg.get(o.id) ?? { no: o.doc_no, buyer: o.buyer ?? "", kg: 0 };
    x.kg += o.kg; orderKg.set(o.id, x);
  }
  const done = milled.filter((b) => b.status === "milled" && b.riceKg && (b.closedAt ?? "") >= from30);
  const inKg = done.reduce((s, b) => s + (b.dryKg ?? b.kg), 0);
  const recoveryOf = (b: (typeof milled)[number]) => (b.riceKg ? Math.round((b.riceKg / (b.dryKg ?? b.kg)) * 1000) / 10 : null);
  const byNo = new Map(milled.map((b) => [b.no, b]));
  const todayIn = intake.filter((r) => r.date === today);

  const rows: Record<string, FxRow[]> = {
    weigh: todayIn.map((r) => ({
      key: r.key, no: r.no, href: r.own ? `/documents/${r.docId}` : "/production/customers", kind: r.own ? "pur" : "cus",
      status: "weighed", variety: r.variety, customer: r.own ? null : r.party, kg: r.kg, tins: r.tins || null,
      moisture: null, riceKg: null, recovery: null,
    })),
    paddy: free.map((s) => s.own
      ? { key: s.itemId, no: s.variety, href: "/production/drying", kind: "pur", status: "inStore", variety: s.variety, customer: null,
          kg: s.freeKg, tins: s.kgPerTin ? s.freeKg / s.kgPerTin : null, moisture: null, riceKg: null, recovery: null }
      : { key: s.lotId, no: s.lotNo, href: "/production/customers", kind: "cus", status: "inStore", variety: s.variety, customer: s.customer,
          kg: s.freeTins * s.kgPerTin, tins: s.freeTins, moisture: null, riceKg: null, recovery: null }),
    dryer: floor.map((d) => ({
      key: d.id, no: d.no, href: "/production/drying", kind: "dry", status: d.dryKg ? "dried" : "drying", variety: d.variety,
      customer: d.own ? null : d.label.slice(0, d.label.lastIndexOf(", ")), kg: d.dryKg ?? d.kg, tins: d.tins, moisture: d.moistureOut ?? d.moistureIn,
      riceKg: null, recovery: null,
    })),
    mill: open.map((b) => ({
      key: b.id, no: b.no, href: `/production/${b.no}`, kind: "mil", status: "planned", variety: b.variety,
      customer: b.own ? null : b.label.slice(0, b.label.lastIndexOf(", ")), kg: b.dryKg ?? b.kg, tins: b.tins, moisture: null, riceKg: null, recovery: null,
    })),
    pack: loose.map((p) => {
      const b = byNo.get(p.batchNo);
      return { key: p.batchId, no: p.batchNo, href: "/production/packing", kind: "mil", status: "toPack", variety: b?.variety ?? "",
        customer: null, kg: b ? b.dryKg ?? b.kg : 0, tins: null, moisture: null,
        riceKg: p.items.reduce((s, i) => s + i.looseKg, 0), recovery: b ? recoveryOf(b) : null };
    }),
    rice: onHand.map((r) => ({
      key: r.id, no: r.code, href: "/items/stock", kind: "fg", status: "onHand", variety: my && r.name_my ? r.name_my : r.name,
      kg: r.kg, tins: null, moisture: null, riceKg: r.kg, recovery: null,
    })),
    dispatch: [
      ...[...orderKg].map(([id, o]) => ({
        key: id, no: o.no, href: `/documents/${id}`, kind: "fg" as const, status: "toDeliver", variety: o.buyer,
        kg: o.kg, tins: null, moisture: null, riceKg: o.kg, recovery: null,
      })),
      ...customers.filter((c) => c.riceDueKg > 0).map((c) => ({
        key: c.id, no: c.name, href: "/production/customers", kind: "cus" as const, status: "owed", variety: c.lots[0]?.variety ?? "",
        customer: c.name, kg: c.riceDueKg, tins: null, moisture: null, riceKg: c.riceDueKg, recovery: null,
      })),
      ...delivered.map((d) => ({
        key: d.id, no: d.doc_no, href: `/documents/${d.id}`, kind: "fg" as const, status: "delivered", variety: d.buyer ?? "",
        kg: d.kg, tins: null, moisture: null, riceKg: d.kg, recovery: null,
      })),
    ],
  };

  // The rice store: our stock, the part of it buyers have ordered (no more than is there, product by product),
  // and customers' milled rice waiting to go back, which is theirs and never in our stock.
  const ordered = new Map<string, number>();
  for (const o of orders) ordered.set(o.item_id, (ordered.get(o.item_id) ?? 0) + o.kg);
  const ourKg = onHand.reduce((s, r) => s + r.kg, 0);
  const orderedKg = onHand.reduce((s, r) => s + Math.min(r.kg, ordered.get(r.id) ?? 0), 0);
  const store = { freeKg: ourKg - orderedKg, orderedKg, customersKg: customers.reduce((s, c) => s + c.riceDueKg, 0),
    shortKg: [...ordered].reduce((s, [id, kg]) => s + Math.max(0, kg - (onHand.find((r) => r.id === id)?.kg ?? 0)), 0) };

  // Dryers: the set list, plus any name a batch was loaded under; hours since each running load went in.
  const running = floor.filter((d) => !d.dryKg);
  const names = [...new Set([...DRYERS, ...running.map((d) => d.dryer)])];
  // shortcut: Asia/Yangon is +06:30 all year; read the offset from DISPLAY_TZ if the mill moves zone.
  const hoursIn = (at: string) => Math.max(0, (Date.now() - Date.parse(`${at.replace(" ", "T")}:00+06:30`)) / 36e5);
  const dryers = names.map((name) => {
    const d = running.find((x) => x.dryer === name);
    return { name, hours: d ? Math.round(hoursIn(d.startedAt) * 10) / 10 : null };
  });

  const paddyDays = Array.from({ length: DAYS }, (_, i) => dayAgo(DAYS - 1 - i))
    .map((date) => intake.filter((r) => r.date === date).reduce((s, r) => s + r.kg, 0));
  const mix = new Map<string, number>();
  for (const r of intake) if (r.date >= from30) mix.set(r.variety, (mix.get(r.variety) ?? 0) + r.kg);
  const bagsOn = new Map(packed.map((r) => [r.date as string, r.bags as number]));

  return {
    stations: STATIONS.map((s): FxStation => ({ ...s, rows: rows[s.key] })),
    store,
    // The dispatch yard: ours ready for buyers (and what their orders lack), customers' rice to hand back, out today.
    yard: { bagKg: BAG_KG, deliverKg: store.orderedKg, shortKg: store.shortKg, orders: orderKg.size,
      owedKg: store.customersKg, owedTo: customers.filter((c) => c.riceDueKg > 0).length,
      outKg: delivered.reduce((s, d) => s + d.kg, 0), deliveries: delivered.length },
    moisture: readings.map((r) => r.m as number),
    dryers,
    paddyKgToday: todayIn.reduce((s, r) => s + r.kg, 0), loadsToday: todayIn.length, paddyDays,
    recovery: inKg ? Math.round((done.reduce((s, b) => s + b.riceKg!, 0) / inKg) * 1000) / 10 : null,
    target: RECOVERY_TARGET,
    mix: [...mix].sort((a, b) => b[1] - a[1]).map(([variety, kg]) => ({ variety, kg })),
    bags: Array.from({ length: DAYS }, (_, i) => dayAgo(DAYS - 1 - i)).map((date) => ({ date, bags: bagsOn.get(date) ?? 0 })),
  };
}
export type FactoryData = Awaited<ReturnType<typeof factoryData>>;

/** The bags chart's days with their names in the reader's language, named on the server. */
export function namedDays(bags: { date: string; bags: number }[], dateLocale: string) {
  return bags.map((d) => {
    const at = new Date(`${d.date}T00:00:00Z`);
    return { ...d, short: at.toLocaleDateString(dateLocale, { timeZone: "UTC", day: "numeric" }),
      long: at.toLocaleDateString(dateLocale, { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }) };
  });
}

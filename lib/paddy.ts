import { sql } from "./db";
import { DEFAULT_RULE, type PaddyRule } from "./paddy-rules";
import { BACK_KEYS, DEFAULT_TOLL, type BackKg, type TollRule } from "./toll-rules";

/** The company's paddy deduction rule, or the example rule until it has saved one. */
export async function paddyRule(co: string): Promise<PaddyRule> {
  const [r] = await sql`select * from paddy_deduction_rule where company_id = ${co}`;
  if (!r) return DEFAULT_RULE;
  return {
    target: Number(r.target_moisture), method: r.method, pctPerPoint: Number(r.pct_per_point),
    bands: { ...DEFAULT_RULE.bands, ...r.bands }, impurity: r.impurity, allowance: Number(r.impurity_allowance),
    stdLb: Number(r.std_lb_per_basket), roundKg: Number(r.round_kg) as 1 | 0.1, roundKs: r.round_ks,
  };
}

/** The company's toll milling fee rule, or the example rule until it has saved one. */
export async function tollRule(co: string): Promise<TollRule> {
  const [r] = await sql`select * from toll_fee_rule where company_id = ${co}`;
  if (!r) return DEFAULT_TOLL;
  return {
    basis: r.basis, rate: Number(r.rate), bagKg: Number(r.bag_kg), countBroken: r.count_broken,
    settles: r.settles, kindKeeps: r.kind_keeps, hybridKeeps: r.hybrid_keeps,
    prices: { broken: Number(r.broken_price), bran: Number(r.bran_price) },
    dryingFee: Number(r.drying_fee), labourFee: Number(r.labour_fee), roundKs: r.round_ks,
  };
}

/**
 * The products a milling run makes, by the example catalogue's codes
 * (scripts/seed-mill-examples.mts). shortcut: fixed codes until products carry
 * their milling role; the owner's real catalogue needs a role per product.
 */
export const MILL_CODES = {
  headA: "RC-001", headB: "RC-002", brokenA: "BP-001", brokenB: "BP-002", bran: "BP-003", husk: "BP-004", fee: "SV-001",
} as const;
export type MillProduct = keyof typeof MILL_CODES;
/** The services a customer's fee is billed as beside the milling fee (rm0009). */
export const FEE_CODES = { drying: "SV-DRY", labour: "SV-LABOUR" } as const;

export type PaddyVariety = { id: string; code: string; name: string; kgPerTin: number; onHandKg: number; costPerKg: number };
export type Party = { id: string; name: string };
export type MillOutput = { id: string; bagKg: number };

/** What the mill's forms choose from: farmers, customers, paddy varieties with their basket and stock, and the products made. */
export async function millMasters(co: string, my: boolean) {
  const [loc] = await sql`select id from location where company_id = ${co} and is_stock_location and code = 'MAIN-WH'`;
  const [varieties, suppliers, customers, products] = await Promise.all([
    sql`select i.id, i.code, i.name, i.name_my, iu.factor::float as kg_per_tin,
               coalesce(s.qty, 0)::float as on_hand, coalesce(s.value, 0)::float as value
          from item i join item_group g on g.id = i.item_group_id and g.code = 'PD'
          join item_uom iu on iu.item_id = i.id join uom u on u.id = iu.uom_id and u.code = 'TIN'
          left join (select item_id, sum(qty_on_hand) as qty, sum(value_on_hand) as value from v_stock_on_hand
                      where company_id = ${co} group by item_id) s on s.item_id = i.id
         where i.company_id = ${co} and i.is_active and i.is_stocked order by i.code`,
    sql`select id, name from business_partner where company_id = ${co} and is_supplier and is_active order by code`,
    sql`select id, name from business_partner where company_id = ${co} and is_customer and is_active order by code`,
    sql`select i.id, i.code, coalesce(iu.factor, 0)::float as bag_kg from item i
          left join item_uom iu on iu.item_id = i.id and iu.uom_id = (select id from uom where company_id = ${co} and code = 'BAG')
         where i.company_id = ${co} and i.code = any(${Object.values(MILL_CODES)})`,
  ]);
  const byCode = new Map((products as any[]).map((p) => [p.code as string, { id: p.id as string, bagKg: p.bag_kg as number }]));
  return {
    locationId: (loc?.id as string) ?? null,
    varieties: (varieties as any[]).map((v): PaddyVariety => ({
      id: v.id, code: v.code, name: (my && v.name_my ? v.name_my : v.name).replace(/^(Paddy|စပါး) - /, ""), kgPerTin: v.kg_per_tin,
      onHandKg: v.on_hand, costPerKg: v.on_hand > 0 ? v.value / v.on_hand : 0,
    })),
    suppliers: suppliers as unknown as Party[],
    customers: customers as unknown as Party[],
    products: Object.fromEntries(Object.entries(MILL_CODES).map(([k, code]) => [k, byCode.get(code) ?? null])) as Record<MillProduct, MillOutput | null>,
  };
}

// ------------------------------------------------------- customer paddy --
// A customer's paddy (rm0004): lots received, milling runs, rice handed back.
// Never the mill's stock; every figure below is worked out from those rows.

export { BACK_KEYS, type BackKey, type BackKg } from "./toll-rules";

export type CustomerLot = {
  id: string; no: string; customerId: string; variety: string; receivedOn: string;
  tins: number; kg: number; tinsLeft: number;
  /** Tins the farmer sold the mill instead of having them milled (rm0011). */
  tinsSold: number;
};

const lotName = (my: boolean, r: any) => (my && r.name_my ? r.name_my : r.name).replace(/^(Paddy|စပါး) - /, "");
const lotRow = (my: boolean) => (r: any): CustomerLot => ({
  id: r.id, no: r.lot_no, customerId: r.customer_id, variety: lotName(my, r), receivedOn: r.received_on,
  tins: r.tins, kg: r.kg, tinsLeft: r.tins_left, tinsSold: r.tins_sold,
});

/** Every customer lot with what is still waiting to be milled, oldest first. */
async function lots(co: string, my: boolean, onlyWaiting: boolean) {
  const rows = await sql`
    select l.id, l.lot_no, l.customer_id, i.name, i.name_my, to_char(l.received_on, 'YYYY-MM-DD') as received_on,
           l.tins::float as tins, l.kg::float as kg, (l.tins - coalesce(m.tins, 0) - s.tins)::float as tins_left, s.tins::float as tins_sold
      from customer_paddy_lot l join item i on i.id = l.item_id
      left join (select lot_id, sum(tins) as tins from customer_paddy_milling where company_id = ${co} group by lot_id) m on m.lot_id = l.id
      -- tins sold to the mill (rm0011) leave the lot too
      cross join lateral (select coalesce((select sum(cs.tins) from customer_paddy_sale cs join document sd on sd.id = cs.document_id where cs.lot_id = l.id and sd.reversed_by_document_id is null), 0) as tins) s
     where l.company_id = ${co} and (not ${onlyWaiting} or l.tins > coalesce(m.tins, 0) + s.tins)
     order by l.received_on, l.lot_no`;
  return (rows as any[]).map(lotRow(my));
}

/** Customers' lots with paddy still waiting to be milled: what the output form picks from. */
export const waitingLots = (co: string, my: boolean) => lots(co, my, true);

export type CustomerPaddy = {
  id: string; name: string; status: string;
  received: number; milled: number; inStore: number;
  riceDueKg: number; riceReturnedKg: number; feeDue: number; feePaid: number;
  /** Still owed back, per product: what the hand-back form offers. */
  due: BackKg;
  lots: CustomerLot[];
};

/**
 * Each customer with paddy at the mill: tins received, milled and waiting;
 * rice out of the runs (less what the mill kept as its fee) against rice
 * handed back; the fee unpaid on their invoices against the fee paid, in
 * cash or in kind. Voided fee invoices count for nothing.
 */
export async function customerPaddy(co: string, my: boolean): Promise<CustomerPaddy[]> {
  const [all, out, back, fees, names] = await Promise.all([
    lots(co, my, false),
    sql`select l.customer_id, sum(m.head_a)::float as "headA", sum(m.head_b)::float as "headB",
               sum(case when m.kept_broken then 0 else m.broken_a end)::float as "brokenA",
               sum(case when m.kept_broken then 0 else m.broken_b end)::float as "brokenB",
               sum(case when m.kept_bran then 0 else m.bran end)::float as bran
          from customer_paddy_milling m join customer_paddy_lot l on l.id = m.lot_id
         where m.company_id = ${co} group by l.customer_id`,
    sql`select customer_id, sum(head_a)::float as "headA", sum(head_b)::float as "headB", sum(broken_a)::float as "brokenA",
               sum(broken_b)::float as "brokenB", sum(bran)::float as bran
          from customer_rice_return where company_id = ${co} group by customer_id`,
    sql`select customer_id, sum(due)::float as due, sum(paid)::float as paid from (
          select l.customer_id,
                 coalesce(sum(s.outstanding) filter (where f.reversed_by_document_id is null), 0) as due,
                 (coalesce(sum(s.paid) filter (where f.reversed_by_document_id is null), 0)
                  + coalesce(sum(k.gross_total) filter (where k.reversed_by_document_id is null), 0)) as paid
            from customer_paddy_milling m join customer_paddy_lot l on l.id = m.lot_id
            left join document f on f.id = m.fee_document_id
            left join v_invoice_status s on s.document_id = m.fee_document_id
            left join document k on k.id = m.kept_document_id
           where m.company_id = ${co} group by l.customer_id
          union all
          -- drying bills of their own (rm0012), at their latest version
          select l.customer_id, coalesce(sum(s.outstanding), 0), coalesce(sum(s.paid), 0)
            from drying_batch d join customer_paddy_lot l on l.id = d.lot_id
            join document f on f.id = fn_current_document(d.fee_document_id) and f.reversed_by_document_id is null
            join v_invoice_status s on s.document_id = f.id
           where d.company_id = ${co} group by l.customer_id
        ) x group by customer_id`,
    sql`select distinct p.id, p.name from business_partner p join customer_paddy_lot l on l.customer_id = p.id where l.company_id = ${co}`,
  ]);
  const by = <T extends { customer_id: string }>(rows: T[]) => new Map(rows.map((r) => [r.customer_id, r]));
  const outBy = by(out as any[]), backBy = by(back as any[]), feeBy = by(fees as any[]);
  return (names as any[]).map((p) => {
    const mine = all.filter((l) => l.customerId === p.id);
    const o = outBy.get(p.id) as any, b = backBy.get(p.id) as any, f = feeBy.get(p.id) as any;
    const due = Object.fromEntries(BACK_KEYS.map((k) => [k, Math.max(0, (o?.[k] ?? 0) - (b?.[k] ?? 0))])) as BackKg;
    const received = mine.reduce((s, l) => s + l.tins, 0), inStore = mine.reduce((s, l) => s + l.tinsLeft, 0);
    const riceDueKg = BACK_KEYS.reduce((s, k) => s + due[k], 0);
    const riceReturnedKg = BACK_KEYS.reduce((s, k) => s + (b?.[k] ?? 0), 0);
    const sold = mine.reduce((s, l) => s + l.tinsSold, 0);
    const feeDue = f?.due ?? 0, milled = received - inStore - sold;
    const status = inStore > 0 ? (milled > 0 ? "pending" : "received")
      : riceDueKg > 0 ? (riceReturnedKg > 0 ? "partReturned" : "produced")
      : feeDue > 0 ? "fullyReturned" : "completed";
    return { id: p.id, name: p.name, status, received, milled, inStore, riceDueKg, riceReturnedKg,
             feeDue, feePaid: f?.paid ?? 0, due, lots: mine.reverse() };
  }).sort((a, b) => b.riceDueKg + b.inStore - (a.riceDueKg + a.inStore));
}

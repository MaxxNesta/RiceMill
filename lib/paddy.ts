import { sql } from "./db";
import { DEFAULT_RULE, type PaddyRule } from "./paddy-rules";
import { DEFAULT_TOLL, type TollRule } from "./toll-rules";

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
    dryingFee: Number(r.drying_fee), roundKs: r.round_ks,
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

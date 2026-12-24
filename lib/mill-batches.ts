import type { Sql, TransactionSql } from "postgres";
import { sql, DISPLAY_TZ } from "./db";
import { FEE_CODES, MILL_CODES } from "./paddy";

/**
 * Drying and milling batches (rm0005): the floor's records between intake and
 * output. Nothing here is posted; whether a batch is in the dryer, dried,
 * planned or done, and what paddy is still free, are worked out from the rows.
 */

/** The dryers the drying form offers. shortcut: fixed here, move to a settings screen when the mill adds one. */
export const DRYERS = ["DRYER-01", "DRYER-02", "SUN-A"];
/** Rice recovery the mill aims for, % of paddy in: the plan form's estimate and the factory view's mark. */
export const RECOVERY_TARGET = 62.5;
/** The main rice bag, kg. */
export const BAG_KG = 48;

/** The pool or a transaction: every reader here can run inside the caller's lock. */
type Q = Sql | TransactionSql;

/** Where a batch's paddy comes from: the mill's own of one variety, or one customer lot. */
export type Source =
  | { own: true; itemId: string; variety: string; kgPerTin: number; freeKg: number }
  | { own: false; lotId: string; lotNo: string; customerId: string; customer: string; variety: string; kgPerTin: number; freeTins: number };

export type DryingRow = {
  id: string; no: string; own: boolean; label: string; variety: string; kg: number; tins: number | null; kgPerTin: number;
  dryer: string; moistureIn: number; startedAt: string; endedAt: string | null; moistureOut: number | null; dryKg: number | null;
  /** The customer lot it came from, and whose (none for the mill's own paddy). */
  lotNo: string | null; customerId: string | null;
};

export type MillingRow = {
  id: string; no: string; own: boolean; itemId: string | null; label: string; variety: string; kg: number; tins: number | null; kgPerTin: number; dryKg: number | null;
  dryNo: string | null; line: string; shift: string; operator: string; startsAt: string;
  /** Its dryer load was billed for drying on its own (rm0012), so the milling bill leaves drying out. */
  dryBilled: boolean;
};

const variety = (my: boolean, r: any) => (my && r.name_my ? r.name_my : r.name).replace(/^(Paddy|စပါး) - /, "");

/**
 * Paddy already promised: in a dryer or dried and not yet planned, or in a
 * milling batch not yet milled. A dried batch planned for milling counts once,
 * through its milling batch; once milled, the stock or the lot has moved.
 */
async function held(q: Q, co: string) {
  const rows = await q`
    select item_id, lot_id, sum(kg)::float as kg, sum(tins)::float as tins from (
      select d.item_id, d.lot_id, d.kg, d.tins from drying_batch d
       where d.company_id = ${co} and d.cancelled_at is null
         and not exists (select 1 from milling_batch m where m.drying_batch_id = d.id and m.cancelled_at is null)
      union all
      select m.item_id, m.lot_id, m.kg, m.tins from milling_batch m
       where m.company_id = ${co} and m.cancelled_at is null and m.closed_at is null
    ) h group by item_id, lot_id`;
  return {
    kg: new Map(rows.filter((r) => r.item_id).map((r) => [r.item_id as string, r.kg as number])),
    tins: new Map(rows.filter((r) => r.lot_id).map((r) => [r.lot_id as string, r.tins as number])),
  };
}

/** What can still go into a dryer or a milling batch: each variety's free stock, each customer lot's free tins. */
export async function freeSources(q: Q, co: string, my: boolean): Promise<Source[]> {
  const [h, own, lots] = await Promise.all([
    held(q, co),
    q`select i.id, i.name, i.name_my, iu.factor::float as kg_per_tin, coalesce(s.qty, 0)::float as on_hand
        from item i join item_group g on g.id = i.item_group_id and g.code = 'PD'
        join item_uom iu on iu.item_id = i.id join uom u on u.id = iu.uom_id and u.code = 'TIN'
        left join (select item_id, sum(qty_on_hand) as qty from v_stock_on_hand where company_id = ${co} group by item_id) s on s.item_id = i.id
       where i.company_id = ${co} and i.is_active and i.is_stocked order by i.code`,
    q`select l.id, l.lot_no, l.customer_id, p.name as customer, i.name, i.name_my, (l.kg / l.tins)::float as kg_per_tin,
             (l.tins - coalesce((select sum(tins) from customer_paddy_milling where lot_id = l.id), 0)
              -- tins sold to the mill (rm0011) leave the lot too
              - coalesce((select sum(cs.tins) from customer_paddy_sale cs join document sd on sd.id = cs.document_id where cs.lot_id = l.id and sd.reversed_by_document_id is null), 0))::float as left
        from customer_paddy_lot l join item i on i.id = l.item_id join business_partner p on p.id = l.customer_id
       where l.company_id = ${co} order by l.received_on, l.lot_no`,
  ]);
  const r2 = (v: number) => Math.round(v * 100) / 100;
  return [
    ...own.map((r): Source => ({ own: true, itemId: r.id, variety: variety(my, r), kgPerTin: r.kg_per_tin,
      freeKg: r2(Math.max(0, r.on_hand - (h.kg.get(r.id) ?? 0))) })),
    ...lots.map((r): Source => ({ own: false, lotId: r.id, lotNo: r.lot_no, customerId: r.customer_id, customer: r.customer,
      variety: variety(my, r), kgPerTin: r.kg_per_tin, freeTins: r2(Math.max(0, r.left - (h.tins.get(r.id) ?? 0))) })),
  ].filter((s) => (s.own ? s.freeKg : s.freeTins) > 0);
}

const SOURCE = (co: string) => sql`
  left join item oi on oi.id = b.item_id
  left join item_uom oiu on oiu.item_id = oi.id and oiu.uom_id = (select id from uom where company_id = ${co} and code = 'TIN')
  left join customer_paddy_lot l on l.id = b.lot_id
  left join item li on li.id = l.item_id
  left join business_partner p on p.id = l.customer_id`;
const SOURCE_COLS = sql`coalesce(oi.name, li.name) as name, coalesce(oi.name_my, li.name_my) as name_my, p.name as customer, p.id as customer_id, l.lot_no,
  coalesce(b.kg, b.tins * l.kg / l.tins)::float as kg_in, b.tins::float as tins,
  coalesce(oiu.factor, l.kg / l.tins)::float as kg_per_tin`;
const label = (my: boolean, r: any) => (r.customer ? `${r.customer}, ${r.lot_no}` : variety(my, r));

/** Drying batches still on the floor: in a dryer, or dried and not yet in a milling batch. */
export async function dryingOnFloor(co: string, my: boolean): Promise<DryingRow[]> {
  const rows = await sql`
    select b.id, b.batch_no, b.dryer, b.moisture_in::float as moisture_in,
           to_char(b.started_at at time zone ${DISPLAY_TZ}, 'YYYY-MM-DD HH24:MI') as started_at,
           to_char(b.ended_at at time zone ${DISPLAY_TZ}, 'YYYY-MM-DD HH24:MI') as ended_at,
           b.moisture_out::float as moisture_out, b.dry_kg::float as dry_kg, ${SOURCE_COLS}
      from drying_batch b ${SOURCE(co)}
     where b.company_id = ${co} and b.cancelled_at is null
       and not exists (select 1 from milling_batch m where m.drying_batch_id = b.id and m.cancelled_at is null)
     order by b.started_at`;
  return rows.map((r: any) => ({
    id: r.id, no: r.batch_no, own: !r.customer, label: label(my, r), variety: variety(my, r), kg: r.kg_in, tins: r.tins,
    kgPerTin: r.kg_per_tin, dryer: r.dryer, moistureIn: r.moisture_in, startedAt: r.started_at,
    endedAt: r.ended_at, moistureOut: r.moisture_out, dryKg: r.dry_kg, lotNo: r.lot_no, customerId: r.customer_id,
  }));
}

/** Milling batches planned and not yet milled: what the output form closes. */
export async function openMilling(co: string, my: boolean): Promise<MillingRow[]> {
  const rows = await sql`
    select b.id, b.batch_no, b.item_id, b.line, b.shift, b.operator,
           to_char(b.starts_at at time zone ${DISPLAY_TZ}, 'YYYY-MM-DD HH24:MI') as starts_at, d.batch_no as dry_no, d.dry_kg::float as dry_kg,
           exists (select 1 from document f where f.id = fn_current_document(d.fee_document_id) and f.reversed_by_document_id is null) as dry_billed, ${SOURCE_COLS}
      from milling_batch b ${SOURCE(co)}
      left join drying_batch d on d.id = b.drying_batch_id
     where b.company_id = ${co} and b.cancelled_at is null and b.closed_at is null
     order by b.starts_at, b.batch_no`;
  return rows.map((r: any) => ({
    id: r.id, no: r.batch_no, own: !r.customer, itemId: r.item_id, label: label(my, r), variety: variety(my, r), kg: r.kg_in, tins: r.tins, kgPerTin: r.kg_per_tin,
    dryKg: r.dry_kg, dryNo: r.dry_no, line: r.line, shift: r.shift, operator: r.operator, startsAt: r.starts_at, dryBilled: r.dry_billed,
  }));
}

/** Free paddy of one source, read inside the caller's transaction (after its lock), for the server's own check. */
export async function freeOf(q: Q, co: string, src: { itemId: string } | { lotId: string }) {
  const all = await freeSources(q, co, false);
  const s = all.find((x) => ("itemId" in src ? x.own && x.itemId === src.itemId : !x.own && x.lotId === src.lotId));
  return s ? (s.own ? s.freeKg : s.freeTins) : 0;
}

/** The next number of a batch series this year: MIL counts the milling runs posted before batches existed too. */
export async function nextBatchNo(q: Q, co: string, kind: "DRY" | "MIL" | "FG", today: string) {
  const yr = today.slice(0, 4), like = `${kind}-${yr}-%`, at = kind.length + 7;
  const [{ n }] = kind === "DRY"
    ? await q`select coalesce(max(substring(batch_no from 10)::int), 0) as n from drying_batch where company_id = ${co} and batch_no like ${like}`
    : kind === "FG"
    ? await q`select coalesce(max(substring(lot_no from ${at}::int)::int), 0) as n from packing_lot where company_id = ${co} and lot_no like ${like}`
    : await q`select greatest(
        (select coalesce(max(substring(batch_no from 10)::int), 0) from milling_batch where company_id = ${co} and batch_no like ${like}),
        (select coalesce(max(substring(reference from 10)::int), 0) from document where company_id = ${co} and doc_type = 'STOCK_ADJUSTMENT' and reference like ${like})
      ) as n`;
  return `${kind}-${yr}-${String(Number(n) + 1).padStart(3, "0")}`;
}

/** Now on the mill's clock, as a datetime-local input wants it. */
export const localNow = () => new Date().toLocaleString("sv-SE", { timeZone: DISPLAY_TZ }).slice(0, 16).replace(" ", "T");
/** A record's day (and time) as the number DataTable sorts by and its date filter reads; 0 when it has none. */
export const dateSort = (s: string | null) => (s ? Date.parse(`${s.replace(" ", "T")}${s.length > 10 ? ":00Z" : "T00:00:00Z"}`) : 0);

/** The last n days at the mill, oldest first, today last (YYYY-MM-DD). */
export const lastDays = (n: number) => {
  const today = Date.parse(`${localNow().slice(0, 10)}T00:00:00Z`);
  return Array.from({ length: n }, (_, i) => new Date(today - (n - 1 - i) * 864e5).toISOString().slice(0, 10));
};

// ---------------------------------------------------------------- packing --
// Packing lots (rm0006): rice from one milled batch put into bags of a size
// fixed to kg. What a batch still has loose is its output less what was packed.

export type PackSize = { id: string; name: string; kg: number };
export type EmptyBag = { id: string; name: string; onHand: number };
export type Packable = { batchId: string; batchNo: string; items: { itemId: string; name: string; looseKg: number }[] };
/** One product of a milled batch: what it made, what is in bags, what is not, and whether the rest was left loose. */
export type PackLine = { itemId: string; name: string; outKg: number; packedKg: number; looseKg: number; leftLoose: boolean };

/** A product still waits for bags: some is loose and it was not left loose. */
export const toPack = (l: PackLine) => l.looseKg > 0.005 && !l.leftLoose;

/** The packing step in words, one product a line: packed, still to pack, or the rest left loose. */
export function packText(say: (key: string, v: Record<string, string>) => string, lines: PackLine[]) {
  const kg = (v: number) => Math.round(v).toLocaleString("en-US");
  return lines.map((l) => say(l.looseKg <= 0.005 ? "stepx.itemPacked" : l.leftLoose ? "stepx.itemLoose" : "stepx.itemToPack",
    { name: l.name, packed: kg(l.packedKg), loose: kg(l.looseKg) })).join("\n");
}

/** What one packing lot holds: a part-filled bag its own kg, otherwise bags x the size. */
const LOT_KG = sql`coalesce(pl.part_kg, pl.bags * u.ref_qty)`;

/** The bags rice goes out in: whole-number units fixed to kilograms, biggest first. */
export async function packSizes(co: string, my: boolean): Promise<PackSize[]> {
  const rows = await sql`
    select u.id, u.name, u.name_my, u.ref_qty::float as kg from uom u join uom k on k.id = u.ref_uom_id and k.code = 'KG'
     where u.company_id = ${co} and u.whole_numbers order by u.ref_qty desc`;
  return rows.map((r) => ({ id: r.id, name: my && r.name_my ? r.name_my : r.name, kg: r.kg }));
}

/** Empty bags the mill stocks: packing items counted in pieces. */
export async function emptyBags(co: string, my: boolean): Promise<EmptyBag[]> {
  const rows = await sql`
    select i.id, i.name, i.name_my, coalesce(s.qty, 0)::float as on_hand
      from item i join item_group g on g.id = i.item_group_id and g.code = 'PK' join uom u on u.id = i.base_uom_id and u.code = 'PC'
      left join (select item_id, sum(qty_on_hand) as qty from v_stock_on_hand where company_id = ${co} group by item_id) s on s.item_id = i.id
     where i.company_id = ${co} and i.is_active and i.is_stocked order by i.code`;
  return rows.map((r) => ({ id: r.id, name: my && r.name_my ? r.name_my : r.name, onHand: r.on_hand }));
}

/** What each milled batch still has to bag, per product: loose and not left loose (see packProgress). */
export async function looseRice(q: Q, co: string, my: boolean, batchId?: string): Promise<Packable[]> {
  const out: Packable[] = [];
  for (const [id, b] of await packProgress(q, co, my, batchId)) {
    const items = b.lines.filter(toPack).map(({ itemId, name, looseKg }) => ({ itemId, name, looseKg }));
    if (items.length) out.push({ batchId: id, batchNo: b.batchNo, items });
  }
  return out;
}

/**
 * Every product of each of the mill's own milled batches, in milling order:
 * the output less what is packed. A product is finished when nothing is
 * loose or the rest was left loose (rm0010); a batch, when all of them are.
 */
export async function packProgress(q: Q, co: string, my: boolean, batchId?: string): Promise<Map<string, { batchNo: string; lines: PackLine[] }>> {
  const rows = await q`
    select b.id as batch_id, b.batch_no, l.item_id, i.name, i.name_my, sum(l.base_qty)::float as out_kg,
           coalesce((select sum(${LOT_KG}) from packing_lot pl join uom u on u.id = pl.bag_uom_id
                      where pl.milling_batch_id = b.id and pl.item_id = l.item_id), 0)::float as packed,
           exists (select 1 from packing_left_loose x where x.milling_batch_id = b.id and x.item_id = l.item_id) as left_loose
      from milling_batch b
      join document_line l on l.document_id = b.document_id and l.base_qty > 0
      join item i on i.id = l.item_id join item_group g on g.id = i.item_group_id and g.code in ('RC', 'BP')
      join item_uom bu on bu.item_id = i.id and bu.uom_id = (select id from uom where company_id = ${co} and code = 'BAG')
     where b.company_id = ${co} and b.item_id is not null and b.closed_at is not null
       ${batchId ? sql`and b.id = ${batchId}` : sql``}
     group by b.id, b.batch_no, b.closed_at, l.item_id, i.name, i.name_my, i.code, g.code
     order by b.closed_at, b.batch_no, g.code = 'RC' desc, i.code`;
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const out = new Map<string, { batchNo: string; lines: PackLine[] }>();
  for (const r of rows) {
    const b = out.get(r.batch_id) ?? { batchNo: r.batch_no as string, lines: [] as PackLine[] };
    b.lines.push({
      itemId: r.item_id, name: my && r.name_my ? r.name_my : r.name, outKg: r2(r.out_kg), packedKg: r2(r.packed),
      looseKg: r2(Math.max(0, r.out_kg - r.packed)), leftLoose: r.left_loose,
    });
    out.set(r.batch_id, b);
  }
  return out;
}

/** The empty bag last used for each size, to offer it again. */
export async function lastBagBySize(co: string): Promise<Record<string, string>> {
  const rows = await sql`
    select distinct on (bag_uom_id) bag_uom_id, bag_item_id from packing_lot
     where company_id = ${co} and bag_item_id is not null order by bag_uom_id, created_at desc`;
  return Object.fromEntries(rows.map((r) => [r.bag_uom_id, r.bag_item_id]));
}

// ---------------------------------------------------------------- history --
// One list per stage, for the record pages. Every figure is read from the
// batch rows and the documents they posted.

const day = (col: unknown) => sql`to_char(${col as never} at time zone ${DISPLAY_TZ}, 'YYYY-MM-DD HH24:MI')`;

export type IntakeRecord = {
  key: string; own: boolean; no: string; docId: string | null; date: string; party: string; variety: string;
  kg: number; tins: number; amount: number | null; milledTins: number | null;
  partyId: string | null;
  /** A customer's lot: the dryer loads and milling batches made from it (the mill's own paddy is pooled, so none). */
  dryNos: string[]; milNos: string[];
};

/** Paddy weighed in: the mill's own (paddy on purchase invoices) and customers' lots. */
export async function intakeHistory(co: string, my: boolean): Promise<IntakeRecord[]> {
  const [own, cus] = await Promise.all([
    sql`select l.id, d.id as doc_id, d.doc_no, to_char(d.doc_date, 'YYYY-MM-DD') as date, p.id as party_id, p.name as party, i.name, i.name_my,
                l.base_qty::float as kg, (l.base_qty / nullif(iu.factor, 0))::float as tins, l.net_amount::float as amount
           from document d join document_line l on l.document_id = d.id
           join item i on i.id = l.item_id join item_group g on g.id = i.item_group_id and g.code = 'PD'
           left join item_uom iu on iu.item_id = i.id and iu.uom_id = (select id from uom where company_id = ${co} and code = 'TIN')
           left join business_partner p on p.id = d.partner_id
          where d.company_id = ${co} and d.doc_type = 'PURCHASE_INVOICE' and d.status = 'POSTED'
            and d.reversed_by_document_id is null
            and not exists (select 1 from document o where o.reversed_by_document_id = d.id)`,
    sql`select l.id, l.lot_no, to_char(l.received_on, 'YYYY-MM-DD') as date, p.id as party_id, p.name as party, i.name, i.name_my,
                array(select batch_no from drying_batch where lot_id = l.id and cancelled_at is null order by batch_no) as dry_nos,
                array(select batch_no from milling_batch where lot_id = l.id and cancelled_at is null order by batch_no) as mil_nos,
                l.kg::float as kg, l.tins::float as tins,
                (select coalesce(sum(m.tins), 0) from customer_paddy_milling m where m.lot_id = l.id)::float as milled
           from customer_paddy_lot l join item i on i.id = l.item_id join business_partner p on p.id = l.customer_id
          where l.company_id = ${co}`,
  ]);
  return [
    ...own.map((r): IntakeRecord => ({ key: r.id, own: true, no: r.doc_no, docId: r.doc_id, date: r.date, party: r.party ?? "",
      variety: variety(my, r), kg: r.kg, tins: r.tins ?? 0, amount: r.amount, milledTins: null, partyId: r.party_id, dryNos: [], milNos: [] })),
    ...cus.map((r): IntakeRecord => ({ key: r.id, own: false, no: r.lot_no, docId: null, date: r.date, party: r.party,
      variety: variety(my, r), kg: r.kg, tins: r.tins, amount: null, milledTins: r.milled, partyId: r.party_id, dryNos: r.dry_nos, milNos: r.mil_nos })),
  ];
}

export type DryingRecord = DryingRow & { status: "drying" | "dried" | "milling" | "milled" | "cancelled"; millNo: string | null; fuelKg: number | null };

/** Every dryer load, with what became of it. */
export async function dryingHistory(co: string, my: boolean): Promise<DryingRecord[]> {
  const rows = await sql`
    select b.id, b.batch_no, b.dryer, b.moisture_in::float as moisture_in, ${day(sql`b.started_at`)} as started_at,
           ${day(sql`b.ended_at`)} as ended_at, b.moisture_out::float as moisture_out, b.dry_kg::float as dry_kg,
           b.fuel_kg::float as fuel_kg, b.cancelled_at is not null as cancelled, m.batch_no as mill_no, m.closed_at is not null as milled,
           ${SOURCE_COLS}
      from drying_batch b ${SOURCE(co)}
      left join milling_batch m on m.drying_batch_id = b.id and m.cancelled_at is null
     where b.company_id = ${co}`;
  return rows.map((r): DryingRecord => ({
    id: r.id, no: r.batch_no, own: !r.customer, label: label(my, r), variety: variety(my, r), kg: r.kg_in, tins: r.tins,
    kgPerTin: r.kg_per_tin, dryer: r.dryer, moistureIn: r.moisture_in, startedAt: r.started_at, endedAt: r.ended_at,
    moistureOut: r.moisture_out, dryKg: r.dry_kg, fuelKg: r.fuel_kg, millNo: r.mill_no, lotNo: r.lot_no, customerId: r.customer_id,
    status: r.cancelled ? "cancelled" : r.mill_no ? (r.milled ? "milled" : "milling") : r.dry_kg ? "dried" : "drying",
  }));
}

export type MillingRecord = Omit<MillingRow, "itemId"> & {
  status: "planned" | "milled" | "cancelled"; closedAt: string | null; docId: string | null; docNo: string | null;
  riceKg: number | null; packedKg: number; lotNo: string | null; customerId: string | null;
};

/** Every milling batch: planned, milled with what it made, or cancelled. */
export async function millingHistory(co: string, my: boolean, no?: string): Promise<MillingRecord[]> {
  const rows = await sql`
    select b.id, b.batch_no, b.line, b.shift, b.operator, ${day(sql`b.starts_at`)} as starts_at, ${day(sql`b.closed_at`)} as closed_at,
           b.cancelled_at is not null as cancelled, d.batch_no as dry_no, d.dry_kg::float as dry_kg,
           exists (select 1 from document f where f.id = fn_current_document(d.fee_document_id) and f.reversed_by_document_id is null) as dry_billed,
           b.document_id as doc_id, doc.doc_no,
           coalesce((select sum(l.base_qty) from document_line l join item i on i.id = l.item_id
                      join item_group g on g.id = i.item_group_id and g.code = 'RC'
                     where l.document_id = b.document_id and l.base_qty > 0 and b.item_id is not null),
                    (select sum(m.head_a + m.head_b) from customer_paddy_milling m where m.milling_batch_id = b.id))::float as rice_kg,
           (select coalesce(sum(${LOT_KG}), 0) from packing_lot pl join uom u on u.id = pl.bag_uom_id
             where pl.milling_batch_id = b.id)::float as packed_kg,
           ${SOURCE_COLS}
      from milling_batch b ${SOURCE(co)}
      left join drying_batch d on d.id = b.drying_batch_id
      left join document doc on doc.id = b.document_id
     where b.company_id = ${co} ${no ? sql`and b.batch_no = ${no}` : sql``}`;
  return rows.map((r): MillingRecord => ({
    id: r.id, no: r.batch_no, own: !r.customer, label: label(my, r), variety: variety(my, r), kg: r.kg_in, tins: r.tins, kgPerTin: r.kg_per_tin,
    dryKg: r.dry_kg, dryNo: r.dry_no, line: r.line, shift: r.shift, operator: r.operator, startsAt: r.starts_at,
    closedAt: r.closed_at, docId: r.doc_id, docNo: r.doc_no, riceKg: r.rice_kg, packedKg: r.packed_kg, lotNo: r.lot_no, customerId: r.customer_id, dryBilled: r.dry_billed,
    status: r.cancelled ? "cancelled" : r.closed_at ? "milled" : "planned",
  }));
}

export type PackingRecord = {
  id: string; no: string; date: string; batchNo: string; product: string; variety: string; size: string; sizeKg: number; bags: number;
  /** What the lot holds: bags x the size, or a part-filled bag's own kg. */
  kg: number; part: boolean;
  bag: string | null; docId: string | null; docNo: string | null;
};

/** Every packing lot. */
export async function packingHistory(co: string, my: boolean, batchId?: string): Promise<PackingRecord[]> {
  const rows = await sql`
    select pl.id, pl.lot_no, to_char(pl.packed_on, 'YYYY-MM-DD') as date, b.batch_no, i.name, i.name_my, v.name as paddy, v.name_my as paddy_my,
           u.name as size, u.name_my as size_my, u.ref_qty::float as size_kg, pl.bags, ${LOT_KG}::float as kg, pl.part_kg is not null as part, e.name as bag, e.name_my as bag_my,
           pl.document_id, d.doc_no
      from packing_lot pl join milling_batch b on b.id = pl.milling_batch_id join item i on i.id = pl.item_id
      left join item v on v.id = b.item_id
      join uom u on u.id = pl.bag_uom_id left join item e on e.id = pl.bag_item_id left join document d on d.id = pl.document_id
     where pl.company_id = ${co} ${batchId ? sql`and pl.milling_batch_id = ${batchId}` : sql``}
     order by pl.created_at desc`;
  return rows.map((r) => ({
    id: r.id, no: r.lot_no, date: r.date, batchNo: r.batch_no, product: my && r.name_my ? r.name_my : r.name, variety: r.paddy ? variety(my, { name: r.paddy, name_my: r.paddy_my }) : "",
    size: my && r.size_my ? r.size_my : r.size, sizeKg: r.size_kg, bags: r.bags, kg: r.kg, part: r.part,
    bag: r.bag ? (my && r.bag_my ? r.bag_my : r.bag) : null, docId: r.document_id, docNo: r.doc_no,
  }));
}

export type OutputLine = { key: string; name: string | null; product: string | null; kg: number; unitCost: number | null; value: number | null };

type Milled = { id: string; own: boolean; docId: string | null };

/** What each milled batch made, by batch id: the milling run's lines in (own), or the customer run's weights. */
export async function batchOutputs(co: string, my: boolean, list: Milled[]): Promise<Map<string, OutputLine[]>> {
  const own = list.filter((b) => b.own && b.docId), cus = list.filter((b) => !b.own);
  const [lines, runs] = await Promise.all([
    own.length ? sql`
      select l.document_id, l.id, i.code, i.name, i.name_my, l.base_qty::float as kg, l.unit_price::float as unit_cost, l.net_amount::float as value
        from document_line l join item i on i.id = l.item_id
       where l.document_id = any(${own.map((b) => b.docId!)}) and l.company_id = ${co} and l.base_qty > 0 order by l.line_no` : [],
    cus.length ? sql`
      select milling_batch_id, head_a::float, head_b::float, broken_a::float, broken_b::float, bran::float, husk::float
        from customer_paddy_milling where milling_batch_id = any(${cus.map((b) => b.id)}) and company_id = ${co}` : [],
  ]);
  const byCode = new Map(Object.entries(MILL_CODES).map(([k, code]) => [code as string, k]));
  const out = new Map<string, OutputLine[]>();
  for (const b of own) out.set(b.id, lines.filter((r) => r.document_id === b.docId).map((r) => ({
    key: r.id, name: my && r.name_my ? r.name_my : r.name, product: byCode.get(r.code) ?? null, kg: r.kg, unitCost: r.unit_cost, value: r.value })));
  for (const m of runs) {
    const map = { headA: m.head_a, headB: m.head_b, brokenA: m.broken_a, brokenB: m.broken_b, bran: m.bran, husk: m.husk } as Record<string, number>;
    out.set(m.milling_batch_id, Object.entries(map).filter(([, kg]) => kg > 0).map(([k, kg]) => ({ key: k, name: null, product: k, kg, unitCost: null, value: null })));
  }
  return out;
}

export const batchOutput = async (co: string, my: boolean, b: Milled) => (await batchOutputs(co, my, [b])).get(b.id) ?? [];

/**
 * What the mill owes the farmers it bought paddy from, per variety (its
 * display name): the paddy purchase invoices' paid and unpaid parts, and how
 * many are not fully paid. Own paddy is pooled by variety, so this is the
 * whole variety, not one batch.
 */
export async function paddyBills(co: string, my: boolean): Promise<Map<string, { paid: number; due: number; open: number }>> {
  const rows = await sql`
    select i.name, i.name_my, sum(s.paid)::float as paid, sum(greatest(s.outstanding, 0))::float as due,
           (count(*) filter (where s.outstanding > 0.5))::int as open
      from v_invoice_status s join document d on d.id = s.document_id
      join lateral (select distinct l.item_id from document_line l where l.document_id = d.id) li on true
      join item i on i.id = li.item_id join item_group g on g.id = i.item_group_id and g.code = 'PD'
     where s.company_id = ${co} and s.doc_type = 'PURCHASE_INVOICE' and d.status = 'POSTED' and d.reversed_by_document_id is null
     group by i.id, i.name, i.name_my`;
  return new Map(rows.map((r) => [variety(my, r), { paid: r.paid, due: r.due, open: r.open }]));
}

/** What the mill owes each farmer for paddy they sold it from their lots (rm0011), by farmer: paid and still owed. Voided sales count for nothing. */
export async function farmerSales(co: string): Promise<Map<string, { paid: number; due: number }>> {
  const rows = await sql`
    select l.customer_id, sum(s.paid)::float as paid, sum(greatest(s.outstanding, 0))::float as due
      from customer_paddy_sale cs join customer_paddy_lot l on l.id = cs.lot_id
      join document d on d.id = cs.document_id and d.reversed_by_document_id is null
      join v_invoice_status s on s.document_id = d.id
     where cs.company_id = ${co} group by l.customer_id`;
  return new Map(rows.map((r) => [r.customer_id as string, { paid: r.paid, due: r.due }]));
}

export type Bill = { amount: number; paid: number; due: number; id: string; no: string };

/** Each farmer's dryer load billed for drying on its own (rm0012), by its number (DRY-…). A voided bill counts for nothing; an amended one is read at its latest version. */
export async function dryBills(co: string): Promise<Map<string, Bill>> {
  const rows = await sql`
    select d.batch_no, f.id, f.doc_no, (s.paid + greatest(s.outstanding, 0))::float as amount, s.paid::float as paid, greatest(s.outstanding, 0)::float as due
      from drying_batch d join document f on f.id = fn_current_document(d.fee_document_id) and f.reversed_by_document_id is null
      join v_invoice_status s on s.document_id = f.id
     where d.company_id = ${co}`;
  return new Map(rows.map((r) => [r.batch_no as string, { amount: r.amount, paid: r.paid, due: r.due, id: r.id, no: r.doc_no }]));
}

export type BatchFees = {
  milling: number; drying: number; labour: number;
  /** A customer's: worth of what the mill kept as payment, and the invoice's paid and unpaid parts. */
  kept: number; paid: number; due: number; invoice: { id: string; no: string } | null;
};

/** Each milled batch's fees, by batch id: a customer's from the lines of the invoice, the mill's own as kept on the batch. */
export async function batchFees(co: string): Promise<Map<string, BatchFees>> {
  const rows = await sql`
    select b.id, b.milling_fee::float as milling, b.drying_fee::float as drying, b.labour_fee::float as labour,
           0::float as kept, 0::float as paid, 0::float as due, null::uuid as doc_id, null as doc_no
      from milling_batch b where b.company_id = ${co} and b.milling_fee is not null
    union all
    select m.milling_batch_id, coalesce(l.milling, 0)::float, coalesce(l.drying, 0)::float, coalesce(l.labour, 0)::float,
           (case when k.reversed_by_document_id is null then coalesce(k.gross_total, 0) else 0 end)::float,
           coalesce(s.paid, 0)::float, coalesce(s.outstanding, 0)::float, f.id, f.doc_no
      from customer_paddy_milling m
      left join document f on f.id = m.fee_document_id and f.reversed_by_document_id is null
      left join v_invoice_status s on s.document_id = f.id
      left join document k on k.id = m.kept_document_id
      left join lateral (
        select sum(dl.net_amount) filter (where i.code not in (${FEE_CODES.drying}, ${FEE_CODES.labour})) as milling,
               sum(dl.net_amount) filter (where i.code = ${FEE_CODES.drying}) as drying,
               sum(dl.net_amount) filter (where i.code = ${FEE_CODES.labour}) as labour
          from document_line dl join item i on i.id = dl.item_id where dl.document_id = f.id) l on true
     where m.company_id = ${co} and m.milling_batch_id is not null`;
  return new Map(rows.map((r) => [r.id as string, {
    milling: r.milling, drying: r.drying, labour: r.labour, kept: r.kept, paid: r.paid, due: r.due,
    invoice: r.doc_id ? { id: r.doc_id, no: r.doc_no } : null,
  }]));
}

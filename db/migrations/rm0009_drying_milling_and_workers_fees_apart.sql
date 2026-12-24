-- Drying, milling and workers' fees apart (owner, 2026-12-23: "drying fee and
-- milling fee is separate. Also other workers fee").
--
-- The drying fee was a setting already, but the customer's invoice carried it
-- inside one Milling fee line. Each fee is now its own service, so the invoice
-- names each and the sales reports count each. The workers' fee (loading,
-- carrying, spreading) is charged per basket of paddy; 0 charges nothing.
--
-- The codes are set by hand so they never land on a service the mill has
-- already numbered. A company without the milling fee gets none here: the
-- example catalogue (scripts/seed-mill-examples.mts) brings all three.

alter table toll_fee_rule
    add column labour_fee numeric(12,2) not null default 0 check (labour_fee >= 0);

insert into item (company_id, item_group_id, serial, code_is_manual, name, name_my, base_uom_id, is_stocked, identity, valuation_method)
select m.company_id, m.item_group_id, s.code, true, s.name, s.name_my, m.base_uom_id, false, 'NONE', m.valuation_method
  from item m
  cross join (values ('SV-DRY', 'Drying fee', 'အခြောက်ခံခ'),
                     ('SV-LABOUR', 'Workers'' fee', 'အလုပ်သမားခ')) s(code, name, name_my)
 where m.code = 'SV-001' and not m.is_stocked
   and not exists (select 1 from item h where h.company_id = m.company_id and h.code = s.code);

-- The mill's own paddy carries the same three fees (owner, 2026-12-23: "own
-- paddy also have fees like customer rice"): what drying, milling and the
-- workers cost for the batch, by the fee rule in force when its output was
-- recorded. Kept on the batch because the rule changes later. A record only:
-- wages and fuel already reach the books as monthly expenses, so posting
-- these too would count them twice. Empty on customers' batches (their fees
-- are on the invoice) and on batches milled before this.
alter table milling_batch
    add column milling_fee numeric(14,2) check (milling_fee >= 0),
    add column drying_fee  numeric(14,2) check (drying_fee >= 0),
    add column labour_fee  numeric(14,2) check (labour_fee >= 0);

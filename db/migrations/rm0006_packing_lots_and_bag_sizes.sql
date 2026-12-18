-- Packing (FG-YYYY-NNN) and the bag sizes rice goes out in (owner,
-- 2026-12-18: "bags are start like 6kg 12kg 24kg 48kg. mainly rice bag is
-- 48kg").
--
-- A bag size is a unit fixed to kilograms, like the pound: any product kept
-- in kg can be packed, sold or bought by the bag of that size, and a new size
-- is added on the Units page. Empty bags are counted in pieces.
--
-- A packing lot puts rice from one milled batch into bags. It posts a stock
-- adjustment (postPacking): the loose rice and the empty bags leave at their
-- cost and the rice comes back in at both, so a packed bag carries its bag.
-- How many kg a lot holds (bags x the size) and how much of a batch is still
-- loose are worked out, never stored.

insert into uom (company_id, code, name, name_my, whole_numbers, ref_uom_id, ref_qty)
select k.company_id, s.code, s.name, s.name_my, true, k.id, s.kg
  from uom k
  cross join (values ('BAG48', 'Bag 48 kg', '၄၈ ကီလို အိတ်', 48),
                     ('BAG24', 'Bag 24 kg', '၂၄ ကီလို အိတ်', 24),
                     ('BAG12', 'Bag 12 kg', '၁၂ ကီလို အိတ်', 12),
                     ('BAG6',  'Bag 6 kg',  '၆ ကီလို အိတ်',  6)) s(code, name, name_my, kg)
 where k.code = 'KG'
on conflict (company_id, code) do nothing;

insert into uom (company_id, code, name, name_my, whole_numbers)
select company_id, 'PC', 'Piece', 'ခု', true from uom where code = 'KG'
on conflict (company_id, code) do nothing;

create table packing_lot (
    id                uuid primary key default gen_random_uuid(),
    company_id        uuid not null references company(id),
    lot_no            text not null,
    milling_batch_id  uuid not null references milling_batch(id),
    item_id           uuid not null references item(id),   -- the rice packed
    bag_uom_id        uuid not null references uom(id),    -- its size, fixed to kg
    bags              integer not null check (bags > 0),
    bag_item_id       uuid references item(id),            -- the empty bags used up, when the mill stocks them
    packed_on         date not null,
    document_id       uuid not null references document(id),
    client_key        text,
    created_at        timestamptz not null default now(),
    created_by_id     uuid references app_user(id),
    unique (company_id, lot_no),
    unique (company_id, client_key)
);
create index packing_lot_batch on packing_lot (milling_batch_id);

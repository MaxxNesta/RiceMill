-- Packing a milled batch to the end (owner, 2026-12-24): what is left of a
-- product is often less than the smallest bag (4 kg of bran, the smallest
-- bag 6 kg), and mills differ in what they bag at all: some bag only rice A
-- and sell rice B loose, some bag everything. So each product of a batch is
-- finished either by bagging it all or by leaving the rest loose.
--
-- A part-filled bag: one bag holding part_kg, less than its size. Its lot
-- posts as any other (the rice out and back in at part_kg, the empty bag
-- with it). Where part_kg is empty the lot holds bags x the size, as before.

alter table packing_lot add column part_kg numeric(14, 3);
alter table packing_lot add constraint packing_lot_part_kg check (part_kg is null or (part_kg > 0 and bags = 1));

-- A product of a batch left loose: what it still has unbagged stays in stock
-- by the kg, to sell loose. A record only, nothing posts; the loose kg is
-- still worked out from the output less what was packed.
create table packing_left_loose (
    company_id        uuid not null references company(id),
    milling_batch_id  uuid not null references milling_batch(id),
    item_id           uuid not null references item(id),
    created_at        timestamptz not null default now(),
    created_by_id     uuid references app_user(id),
    primary key (milling_batch_id, item_id)
);

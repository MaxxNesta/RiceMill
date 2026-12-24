-- A farmer sells the mill paddy they left for milling (owner, 2026-12-24:
-- the "sell to the mill" button). The tins sold leave the farmer's lot and
-- become the mill's own paddy, bought on a purchase invoice from that farmer
-- (posted with its receipt, as any paddy intake is). The sale is this row
-- and its invoice: voiding the invoice undoes it, and a lot's waiting tins
-- are worked out as received less milled less sold, never stored.

create table customer_paddy_sale (
    id             uuid primary key default gen_random_uuid(),
    company_id     uuid not null references company(id),
    lot_id         uuid not null references customer_paddy_lot(id),
    tins           numeric(10,2) not null check (tins > 0),
    document_id    uuid not null references document(id),   -- the purchase invoice
    client_key     text,
    created_at     timestamptz not null default now(),
    created_by_id  uuid references app_user(id),
    unique (company_id, client_key)
);
create index customer_paddy_sale_lot on customer_paddy_sale (lot_id);

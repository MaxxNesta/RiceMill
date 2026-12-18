-- Drying batches (DRY-YYYY-NNN) and milling batches (MIL-YYYY-NNN): the
-- floor's own records between paddy intake and milling output (owner,
-- 2026-12-18: "build milling batches plan to output", "build drying also").
--
-- Neither posts anything. Drying is weights only: the mill's paddy stays in
-- stock at its weighed-in weight and cost (production-costing decision), the
-- dried weight only feeds recovery. A milling batch posts when its output is
-- recorded: the mill's own as the milling run (MIL- reference), a customer's
-- as the fee. Each batch has one source: the mill's paddy of one variety (kg)
-- or one customer lot (tins); a milling batch may take one dried batch whole.
-- Whether a batch is drying, dried, planned, milled or cancelled, and how
-- much paddy is still free to plan, are worked out from these rows.

create table drying_batch (
    id             uuid primary key default gen_random_uuid(),
    company_id     uuid not null references company(id),
    batch_no       text not null,
    item_id        uuid references item(id),                  -- the mill's own paddy
    kg             numeric(12,2),
    lot_id         uuid references customer_paddy_lot(id),    -- or a customer's lot
    tins           numeric(10,2),
    check ((item_id is not null and kg > 0 and lot_id is null and tins is null)
        or (lot_id is not null and tins > 0 and item_id is null and kg is null)),
    dryer          text not null,
    moisture_in    numeric(4,1) not null check (moisture_in between 0 and 40),
    started_at     timestamptz not null,
    -- Filled in together when the dryer is unloaded.
    ended_at       timestamptz,
    moisture_out   numeric(4,1) check (moisture_out between 0 and 40),
    dry_kg         numeric(12,2) check (dry_kg > 0),
    fuel_kg        numeric(12,2) check (fuel_kg >= 0),
    check ((ended_at is null) = (dry_kg is null) and (dry_kg is null) = (moisture_out is null)),
    cancelled_at   timestamptz,
    client_key     text,
    created_at     timestamptz not null default now(),
    created_by_id  uuid references app_user(id),
    unique (company_id, batch_no),
    unique (company_id, client_key)
);

create table milling_batch (
    id               uuid primary key default gen_random_uuid(),
    company_id       uuid not null references company(id),
    batch_no         text not null,
    item_id          uuid references item(id),
    kg               numeric(12,2),
    lot_id           uuid references customer_paddy_lot(id),
    tins             numeric(10,2),
    check ((item_id is not null and kg > 0 and lot_id is null and tins is null)
        or (lot_id is not null and tins > 0 and item_id is null and kg is null)),
    drying_batch_id  uuid references drying_batch(id),        -- taken whole, when the paddy was dried first
    line             text not null check (line in ('A', 'B')),
    shift            text not null check (shift in ('day', 'night')),
    operator         text not null default '',
    starts_at        timestamptz not null,
    -- Set when the output is recorded; document_id is what that posted.
    closed_at        timestamptz,
    document_id      uuid references document(id),
    cancelled_at     timestamptz,
    check (closed_at is null or cancelled_at is null),
    client_key       text,
    created_at       timestamptz not null default now(),
    created_by_id    uuid references app_user(id),
    unique (company_id, batch_no),
    unique (company_id, client_key)
);
-- A dried batch goes to the mill once, unless that milling batch was cancelled.
create unique index milling_batch_drying_once on milling_batch (drying_batch_id)
    where drying_batch_id is not null and cancelled_at is null;

alter table customer_paddy_milling add column milling_batch_id uuid references milling_batch(id);

-- A customer's paddy held at the mill to be milled for a fee, and the rice
-- handed back from it (owner, 2026-12-18).
--
-- Toll paddy is never the mill's stock: weights only, kept here outside the
-- ledger; the fee stays an ordinary sales invoice (and a stock adjustment for
-- what the mill keeps in kind), posted by lib/posting.ts as before.
--
-- A lot (CUS-YYYY-NNN) is milled in one or more runs; the rice it gives is
-- handed back in any number of parts, on any day. What is still waiting, still
-- owed back and the lot's state are worked out from these rows, never stored.
-- Husk stays at the mill as fuel and is never owed back.

create table customer_paddy_lot (
    id             uuid primary key default gen_random_uuid(),
    company_id     uuid not null references company(id),
    lot_no         text not null,
    customer_id    uuid not null references business_partner(id),
    item_id        uuid not null references item(id),            -- the paddy variety
    received_on    date not null,
    -- Both as agreed with the customer at the gate: weighed (kg, tins worked
    -- out from the variety's basket weight) or counted (tins, kg worked out).
    measured       text not null check (measured in ('kg', 'tins')),
    tins           numeric(10,2) not null check (tins > 0),
    kg             numeric(12,2) not null check (kg > 0),
    moisture       numeric(4,1) not null check (moisture between 0 and 40),
    impurity       numeric(4,1) not null check (impurity between 0 and 50),
    note           text,
    client_key     text,
    created_at     timestamptz not null default now(),
    created_by_id  uuid references app_user(id),
    unique (company_id, lot_no),
    unique (company_id, client_key)
);
create index customer_paddy_lot_customer on customer_paddy_lot (company_id, customer_id);

-- One milling run of (part of) a lot: what came out, in kg, and how the fee
-- was settled. kept_* is what the mill took as its fee in kind.
create table customer_paddy_milling (
    id               uuid primary key default gen_random_uuid(),
    company_id       uuid not null references company(id),
    lot_id           uuid not null references customer_paddy_lot(id),
    milled_on        date not null,
    tins             numeric(10,2) not null check (tins > 0),
    head_a           numeric(12,2) not null check (head_a >= 0),
    head_b           numeric(12,2) not null check (head_b >= 0),
    broken_a         numeric(12,2) not null check (broken_a >= 0),
    broken_b         numeric(12,2) not null check (broken_b >= 0),
    bran             numeric(12,2) not null check (bran >= 0),
    husk             numeric(12,2) not null check (husk >= 0),
    settle           text not null check (settle in ('cash', 'kind', 'hybrid')),
    kept_broken      boolean not null,
    kept_bran        boolean not null,
    fee_document_id  uuid references document(id),     -- the sales invoice, when part is paid in cash
    kept_document_id uuid references document(id),     -- the stock adjustment, when the mill keeps goods
    created_at       timestamptz not null default now(),
    created_by_id    uuid references app_user(id)
);
create index customer_paddy_milling_lot on customer_paddy_milling (lot_id);

-- Rice handed back to a customer, in kg per product: any part, any day.
create table customer_rice_return (
    id             uuid primary key default gen_random_uuid(),
    company_id     uuid not null references company(id),
    customer_id    uuid not null references business_partner(id),
    returned_on    date not null,
    head_a         numeric(12,2) not null check (head_a >= 0),
    head_b         numeric(12,2) not null check (head_b >= 0),
    broken_a       numeric(12,2) not null check (broken_a >= 0),
    broken_b       numeric(12,2) not null check (broken_b >= 0),
    bran           numeric(12,2) not null check (bran >= 0),
    check (head_a + head_b + broken_a + broken_b + bran > 0),
    note           text,
    client_key     text,
    created_at     timestamptz not null default now(),
    created_by_id  uuid references app_user(id),
    unique (company_id, client_key)
);
create index customer_rice_return_customer on customer_rice_return (company_id, customer_id);

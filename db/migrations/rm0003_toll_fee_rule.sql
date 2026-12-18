-- The mill's own fee for milling a customer's paddy (owner, 2026-12-18).
--
-- Toll milling (ကြိတ်ခ) is charged per bag of rice that comes out at most
-- Myanmar mills, per basket of paddy at village mills, and partly or wholly in
-- by-products the mill keeps. The owner asked for it to be a setting, like the
-- paddy buying rule (rm0002). lib/toll-rules.ts applies and checks it; one row
-- per company, and a company with no row uses that file's example rule.

create table toll_fee_rule (
    company_id     uuid primary key references company(id),
    basis          text not null check (basis in ('riceBag', 'paddyTin', 'riceKg')),
    rate           numeric(12,2) not null check (rate > 0),
    bag_kg         numeric(5,1) not null check (bag_kg between 10 and 100),
    count_broken   boolean not null,
    -- The ways a customer may pay, in the order offered: cash, kind, hybrid.
    settles        text[] not null check (cardinality(settles) between 1 and 3
                                          and settles <@ array['cash', 'kind', 'hybrid']),
    kind_keeps     text[] not null check (kind_keeps <@ array['broken', 'bran']),
    hybrid_keeps   text[] not null check (hybrid_keeps <@ array['broken', 'bran']),
    broken_price   numeric(12,2) not null check (broken_price >= 0),
    bran_price     numeric(12,2) not null check (bran_price >= 0),
    drying_fee     numeric(12,2) not null check (drying_fee >= 0),
    round_ks       integer not null check (round_ks in (1, 10, 100)),
    updated_at     timestamptz not null default now()
);

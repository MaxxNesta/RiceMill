-- The mill's own rule for paying for wet and dirty paddy (owner, 2026-12-18).
--
-- A truck's net weight is not what the mill pays for: water above the target
-- moisture and the impurities come off first. Myanmar publishes no rule (14%
-- is only the reference behind the floor price), so each mill sets its own,
-- and the owner asked for it to be a setting with a choice of methods.
-- lib/paddy-rules.ts applies it and checks it; one row per company, and a
-- company with no row uses that file's example rule.
--
-- bands holds one table per band method, so switching method keeps each:
--   {"table":  [{"upTo": 15, "v": 1}, ...]   % of the weight off
--    "price":  [...]                          % off the price
--    "basket": [...]}                         pounds counted as one basket

create table paddy_deduction_rule (
    company_id          uuid primary key references company(id),
    target_moisture     numeric(4,1) not null check (target_moisture between 8 and 20),
    method              text not null check (method in ('table', 'shrink', 'perPoint', 'price', 'basket')),
    pct_per_point       numeric(5,2) not null check (pct_per_point > 0 and pct_per_point <= 10),
    bands               jsonb not null,
    impurity            text not null check (impurity in ('full', 'allowance', 'none')),
    impurity_allowance  numeric(4,1) not null check (impurity_allowance between 0 and 10),
    std_lb_per_basket   numeric(5,1) not null check (std_lb_per_basket between 30 and 80),
    round_kg            numeric(2,1) not null check (round_kg in (0.1, 1)),
    round_ks            integer not null check (round_ks in (1, 10, 100)),
    updated_at          timestamptz not null default now()
);

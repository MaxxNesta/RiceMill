-- Packing without empty bags counted (owner's packing, 2026-12-18): when the
-- mill does not stock the bags, a packing lot moves no value. The rice is the
-- same rice at the same cost, so nothing posts; the lot is a record only, as
-- a drying batch is. document_id is then empty.

alter table packing_lot alter column document_id drop not null;

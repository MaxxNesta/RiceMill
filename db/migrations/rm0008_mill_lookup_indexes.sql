-- Indexes for the lookups the mill's lists make once per row (owner asked
-- for a query check, 2026-12-18): a customer lot's dryer loads and milling
-- batches (Paddy intake's "Went into"), and a customer batch's run (the rice
-- on Batches and a batch's output). Without them each row scans the table.

create index if not exists drying_batch_lot on drying_batch (lot_id) where lot_id is not null;
create index if not exists milling_batch_lot on milling_batch (lot_id) where lot_id is not null;
create index if not exists customer_paddy_milling_batch on customer_paddy_milling (milling_batch_id) where milling_batch_id is not null;

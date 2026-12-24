-- Drying and milling are two bills (owner, 2026-12-24): a farmer's paddy is
-- billed for drying when it comes out of the dryer, a sales invoice for the
-- drying service (SV-DRY) at the fee rule's drying fee a basket, owed even
-- if the paddy is never milled. The milling bill at milling then leaves the
-- drying out. A load dried before this has no drying bill: its drying stays
-- on its milling bill, as before. Voiding the drying bill makes it as if
-- none was made.

alter table drying_batch add column fee_document_id uuid references document(id);

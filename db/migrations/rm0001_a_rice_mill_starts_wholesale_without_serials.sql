-- A rice mill starts wholesale, without serial numbers (RiceMill fork, 2026-12-17).
--
-- rm = RiceMill's own migration series. 0001–0284 came from the Phone ERP and
-- keep Phone's numbers; RiceMill's never take a 4-digit number (CLAUDE.md).
--
-- RiceMill is copied from the Phone ERP, whose companies start as phone shops:
-- counter retail (0117: retail_mode default true) and IMEI tracking on whenever
-- the switch is absent (0200, lib/features.ts). A mill buys paddy and sells
-- bagged rice to buyers by order and delivery, and counts its stock by weight,
-- never by unit. So a new company here starts with the trading flow and with
-- serial tracking switched off. Both remain per-company choices; this only
-- changes where a new company starts. Companies that already exist keep theirs.

alter table company alter column retail_mode set default false;

alter table company alter column features
  set default '{"serial_tracking": false}'::jsonb;

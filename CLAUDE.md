# Working with Claude on this repo

**RiceMill ERP** (`MaxxNesta/RiceMill`): an ERP for a rice mill, copied on
2026-12-17 from the Phone Retail ERP (`MaxxNesta/Phone`, branch `dev`, commit
08d82a4), which is itself a fork of a trading ERP. The mill's flow:
procurement (paddy weigh-in) → drying → husking/milling → grading & packing →
selling. The owner's demo of the target: https://rice-mill-overview.kaunghtet2782001.chatgpt.site

## What was taken from Phone, and what was not

- **Kept unchanged:** the ledger and posting engine (`lib/posting.ts`), all 284
  migrations, purchases, sales, inventory, finance, reports, HR, fixed assets,
  auth/roles, the till (POS), and serial-number tracking (switched off by
  default, see rm0001).
- **Removed:** secondhand purchase / trade-in, warranty lookup and warranty
  claims, the Apple / retail catalogue seeded on company setup, Apple product
  photo credits. Their tables still exist (migrations are never edited); no
  screen or action uses them.
- **Quantities only (owner, 2026-12-18):** no IMEI / serial numbers and no
  warranty. With serial tracking off, the product list, product form, product
  edit page and Sales & margin report leave out tracking and warranty; the
  receipt editor has no warranty group; the search boxes no longer say IMEI.
  The serial code stays in the engine, behind the switch.
- **Changed:** rm0001 starts a new company wholesale (order → delivery →
  invoice) with serial tracking off; setup seeds kilograms as the only unit.
- **Production, partly built:** three floor forms post real documents
  (actions `receivePaddy`, `millPaddy`, `chargeTollFee`): paddy intake is a
  purchase with receipt; a milling run is a stock adjustment referenced
  `MIL-YYYY-NNN` (`postMillingRun`: paddy out at FIFO cost, broken rice and
  bran in at set prices, rice carries the rest); a customer's milling fee is a
  sales invoice for SV-001 plus, when paid in kind, a stock adjustment
  credited to 4150. Products are found by the example codes in
  `MILL_CODES` (lib/paddy.ts).
- **Customer paddy lots (rm0004), outside the ledger:** intake of a customer's
  paddy saves a lot `CUS-YYYY-NNN` (`receiveCustomerPaddy`); it is milled in
  parts through milling batches (below), `chargeTollFee` recording each run
  with its fee documents; rice goes back in any number of parts
  (`returnCustomerRice`). Waiting tins, rice owed back, status and unpaid fee
  are worked out (`customerPaddy` in lib/paddy.ts), never stored.
- **Sell to the mill (rm0011, owner 2026-12-24):** a farmer may sell the
  mill tins still waiting in their lot (`sellLotToMill`, the floor panel's
  "တောင်သူဆီက ဝယ်ရန်", Buy from the farmer): a purchase invoice from the farmer at a price a
  basket, less the paddy rule's deduction for the lot's moisture and
  impurity; the tins come into stock as the mill's own paddy. Row in
  `customer_paddy_sale`; voiding the invoice puts the tins back. A lot's
  waiting tins are received less milled less sold, wherever worked out.
- **Drying and milling batches (rm0005), outside the ledger:** a drying batch
  `DRY-YYYY-NNN` holds own paddy (kg) or a customer lot (tins) from load to
  unload (`startDrying`, `finishDrying`); a milling batch `MIL-YYYY-NNN` is
  planned on a line from a dried batch, whole, or from free paddy
  (`planMilling`), and the output form closes it (`millPaddy` posts the
  run referenced by the batch number; `chargeTollFee` for a customer's).
  An open batch holds its paddy: what is free is worked out in
  lib/mill-batches.ts, never stored. Drying is weights only: own paddy leaves
  at its wet kg and cost; the dried kg is only the yield base. Times from
  datetime-local inputs go to SQL as `${s}::text::timestamp at time zone
  ${DISPLAY_TZ}`: without `::text` postgres.js reads the string as a Date in
  the server's zone.
- **Packing (rm0006, rm0007, rm0010):** bag sizes are units fixed to kg (Bag 48 / 24 /
  12 / 6 kg; 48 kg is the main rice bag; add a size on the Units page). A
  packing lot `FG-YYYY-NNN` (`packRice`) bags rice from one milled batch of
  the mill's own, never more than it still has loose. With empty bags
  counted (packing items in pieces) it posts `postPacking`: rice and bags
  out at FIFO cost, the rice back in carrying both. Without, nothing posts
  and the lot is a record only (document_id empty). Each product of a
  batch is finished by bagging it all or leaving the rest loose (owner,
  2026-12-24: mills differ in what they bag): less than one bag left goes
  into one part-filled bag (`part_kg`), or `leaveLoose` records the product
  as not bagged further, its rest staying in stock by the kg. What is still
  to pack is `packProgress` in lib/mill-batches.ts, never stored.
- **Mill floor (owner, 2026-12-23):** `/production` is one board, a card for
  each lot or batch still on its way, by stage, own or customer's; a side panel
  over the cards holds the next job as a short form, then the details
  (`lib/mill-floor.ts`, `components/mill-floor.tsx`, `floor-forms.tsx`). Floor
  workers use it in Burmese: [docs/09-mill-floor-handoff.md](docs/09-mill-floor-handoff.md)
  has the rules its screens follow. A customer's paddy ends handed back with
  its fee collected; the mill's own is packed and dispatched. Drying, milling and workers' fees are
  apart (rm0009): a line each on a customer's invoice, a record only on the
  mill's own batch.
  A farmer's paddy has two bills (rm0012, owner 2026-12-24): unloading the
  dryer posts the drying bill (SV-DRY, `drying_batch.fee_document_id`), and
  the milling bill then leaves drying out; the floor panel shows both and
  their total. A load dried before rm0012 keeps drying on its milling bill.
  A load whose drying bill stands is not cancelled until the bill is voided.
- **Records:** `/production/records` lists every lot on its road: paddy
  free in store (own by variety, customers' lots), dryer loads not yet
  planned, and milling batches, each with a stage bar whose steps link to
  that step's record (`?q=` opens a records list searched to one number);
  `/production/[no]` is one batch with its progress line; intake, drying and packing have lists at
  `/production/<stage>/history`, the forms stay at `/production/<stage>`.
  All from lib/mill-batches.ts. The factory view (`/`) reads the same
  records through lib/factory.ts and reloads them every minute; nothing on
  it is sample data. Its dispatch shows buyers' rice still to deliver
  (v_order_outstanding) and today's deliveries beside customers' rice owed
  back; its rice store splits the rice into ours free, ours ordered, and
  customers' (never in our stock). The dispatch yard on the photo
  (components/dispatch-yard.tsx) draws those figures as sacks, 48 kg each:
  gold band ordered, blue band customers', outline ordered but not in stock;
  no animation (owner, 2026-12-18). Not built: polishing, QC, dispatch as stages;
  correcting a wrong lot, hand-back, closed batch or packing lot; landed
  cost on intake; machinery; meter or scale readings.
- **Look (owner, 2026-12-24):** the mill screens have the soft look
  (production.css, last section): a green to cream ground, white rounded
  cards, one pastel colour a stage, which the stage's main button has too.
  It replaced plain black and white (2026-12-18). The rest of the ERP stays
  black and white; only the factory view keeps the photo and glass.
- **Menu (owner, 2026-12-18):** the retail add-ons (offers, members, gift
  cards, shift close) and HR & Payroll are hidden (`MILL_HIDES` in
  lib/nav-tree.ts); their pages still open by address.
- A category marked Not for sale (`purchase_only`) holds no stock (0268):
  paddy and packing must not be in one.

The phone-named routes `/reports/phone-sales` (Sales & margin) and
`/reports/phone-stock` (Inventory Aging) are generic reports; only the paths
kept their old names.

## RiceMill and Phone are separate

Owner's decision (2026-12-17): the copy was one-off. Phone changes are never
brought into RiceMill, and RiceMill never touches Phone. Build here.

`referencerepo/` is the Phone snapshot the copy came from: its own git repo,
gitignored, excluded from tsconfig and eslint. Never edit it, and never touch
the owner's Phone working copy at `d:\phone\Phone`. Its `CLAUDE.md` describes
Phone, not this repo.

## Read first

- [docs/04-development.md](docs/04-development.md) — setup, scripts, and the
  hard rules for touching the ledger (never write outside `lib/posting.ts`,
  never store a derived figure, corrections are reversals, never edit an
  applied migration; add a new one instead)
- [docs/02-posting-matrix.md](docs/02-posting-matrix.md) — what every document
  type does to the ledger
- [docs/01-document-flow.md](docs/01-document-flow.md) and
  [docs/03-decisions.md](docs/03-decisions.md) — inherited design decisions
- [docs/06-phone-retail.md](docs/06-phone-retail.md) — Phone's fork record.
  Still describes engine behaviour this repo has (retail posting, serials,
  foreign-currency purchases, quarantine); its work list is Phone's, not ours.
- [docs/05-ui-rebuild.md](docs/05-ui-rebuild.md) — how the theme is layered.

## Git

- **Never commit or push unless the owner asks.** Commits carry only the
  owner as author: no Co-Authored-By, no tool attribution lines, in commits
  or PR descriptions.
- Stage explicit paths, never `-A`/`.`.

## Databases

RiceMill has **its own** Neon project. Its database, endpoint `ep-raspy-pine`,
is what local `.env` points at and what the guarded scripts
(`scripts/set-package.mjs`, `scripts/test-accounts.mjs`,
`scripts/profile-hot-queries.mts`, `loadtest/*.mjs`) allow. It is the only
RiceMill database so far: once real data goes in, give it a separate dev
branch for tests and move the guards to that.

**Never point this app at the Phone ERP's databases** (`ep-winter-leaf`,
`ep-billowing-boat`, `ep-flat-cloud`) or the trading ERP's. Test suites under
`scripts/` empty transactions on whatever `DATABASE_URL` points at.

- Migrations are not run by the build: `npm run db:migrate` by hand.
- **RiceMill's own migrations are `rm0001_…`, `rm0002_…`**, never the next
  4-digit number: `0001`–`0284` are Phone's, and Phone keeps numbering its
  own. Letters sort after digits, so a fresh database runs every Phone
  migration first, then RiceMill's. A Phone migration taken later keeps its
  Phone filename unchanged.
- A fresh database: `npm run db:migrate`, then
  `npx tsx scripts/bootstrap.mjs "Mill Name" CODE`, then open `/login` to
  create the first administrator.
- `.github/workflows/nightly-backup.yml` has its schedule off until RiceMill
  has a production database and the backup secrets in this repo.

## Auth

`SIGN_IN_REQUIRED` in `lib/features.ts` is **off** for now, the deployed site
included (owner, 2026-12-18): everyone acts as the owner. Turn it on (true, or
`AUTH_REQUIRED=true` on Vercel) before real data goes in. Roles and permissions live in
`lib/auth-core.ts`; `middleware.ts` gates pages by path and every server
action in `lib/actions.ts` calls `requirePermission` first. A new server action
must do the same — the menu hiding a link is not access control.

## Working style

- Long pasted "advice" documents about this app's design: verify every claim
  against the code before implementing it.
- For a broad request or a hard-to-reverse design fork, survey the code for
  the real options and offer a small set of grounded choices.

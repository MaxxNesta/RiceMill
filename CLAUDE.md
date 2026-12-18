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
  `MILL_CODES` (lib/paddy.ts). Not built: drying, the batch board (still
  sample data), customer paddy lots, landed cost on intake, quality,
  machinery.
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

# RiceMill

An ERP for a rice mill in Myanmar: paddy procurement, drying, milling,
packing, stock by weight, sales and deliveries, and a full general ledger.

Built on the Phone Retail ERP's codebase (itself a fork of a Myanmar trading
ERP), with the phone-shop features taken out. See [CLAUDE.md](CLAUDE.md) for
what was kept, removed and changed, and what is still to build (production
batches, quality, machinery).

## Design principles (inherited)

1. **The general ledger is the truth.** Every business document generates
   journal entries. Reports read the ledger, never the documents.
2. **Nothing is edited or deleted.** Corrections are reversal documents.
3. **Documents don't know their accounts.** Posting rules resolve GL accounts
   from item group, partner, warehouse and tax code.
4. **Client-specific behaviour lives in data, never in a branch.**
5. **Unicode-native.** Burmese text is stored, searched, sorted and printed
   correctly.

## Getting started

[docs/04-development.md](docs/04-development.md). In short: `npm install`,
copy `.env.example` to `.env` pointing at RiceMill's own database,
`npm run db:migrate`, `npx tsx scripts/bootstrap.mjs "Mill Name" CODE`,
`npm run dev`.

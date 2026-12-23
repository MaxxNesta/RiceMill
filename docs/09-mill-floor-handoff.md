# Handoff: the mill floor board

Work in progress on branch `claude/project-thread-ecnjh4`, started 2026-12-23.
Read this first, then continue from "What is left". Delete this file when the
work is merged.

## What the owner decided (2026-12-23)

- The mill screens felt too complex. One page shows the whole workflow: a grid
  of cards by stage, with details in a side panel.
- The panel covers the cards and never pushes them. Full screen on a phone.
- Every card says own paddy or customer paddy. A customer's paddy keeps its
  `CUS-` number as the main number all the way through.
- Progress is a flat bar in clear, distinct states (done, running, waiting, not
  yet, skipped). No big numbered circles.
- One colour a stage: intake blue, drying yellow, milling green, packing
  purple, dispatch pink. A pulse only where a dryer or a line is running.
- The panel has one big next-step button, then Paddy, Money, History and the
  records on one page, no tabs. The aim is the simplicity of a small mill app.
- Drying fee, milling fee and workers' fee are separate. They apply to
  customers' paddy and to the mill's own.

## What is built

- `/production` is the Mill floor: `app/production/page.tsx`,
  `components/mill-floor.tsx`, `components/floor-forms.tsx`,
  `lib/mill-floor.ts`, and the last sections of `app/production.css`.
- The old Batches page, without its board, is `/production/records`.
- Loading and unloading a dryer, planning milling and packing open in the
  panel. Receive paddy and Record output stay full pages. Hand back opens the
  customer on Customer paddy.
- `rm0009`: a workers' fee in the fee rule (per basket, 0 to begin with), the
  services `SV-DRY` and `SV-LABOUR`, and three fee columns on `milling_batch`.
  A customer's invoice has a line for each fee.

## Readings to confirm with the owner

- The mill's own fees use the same rates as customers' and are a record only.
  They are not posted, because wages and fuel already reach the books as
  monthly expenses and would count twice.
- Nobody records when a milling run really starts, so a batch counts as
  running from its planned start time.
- When the mill keeps broken rice or bran as payment, it pays the milling fee
  first, then the workers, then the drying.

## What is left

1. Run every step against a local test database with example records: load,
   unload, plan, output (cash, in kind, part kind), pack, hand back, cancel.
2. Check that the invoice lines, unpaid fee and own-batch fees are right, and
   run `node scripts/check.mjs`.
3. Look at the board and panel on a computer and a phone, in English and
   Myanmar, light and dark. Have a Myanmar reader check the new wording.
4. Update the Records and Production notes in `CLAUDE.md`.
5. Ask the owner before opening a pull request or merging.

Checked so far: type check, lint on the changed files, `npm run i18n:check`,
and the migration on a fresh local database. The screens have not been tried.

## Before it goes live

Run `npm run db:migrate` on the RiceMill database before this code is deployed:
the pages read the new columns. Never use the Phone databases (see `CLAUDE.md`).

`npm ci` fails because `package-lock.json` is out of step with `package.json`
(missing `@swc/helpers`). It was so before this work;
`npm install --no-package-lock` works.

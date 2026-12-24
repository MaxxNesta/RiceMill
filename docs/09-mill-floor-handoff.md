# Handoff: the mill floor board

Work in progress on branch `claude/project-thread-ecnjh4`, started 2026-12-23.
Read this first, then continue from "What is left". When the work is
merged, keep only "For the people who use it".

## What the owner decided (2026-12-23)

- The mill screens felt too complex. One page shows the whole workflow: a grid
  of cards by stage, with details in a side panel.
- The panel covers the cards and never pushes them. Full screen on a phone.
- Every card says own paddy or customer paddy. A customer's paddy keeps its
  `CUS-` number as the main number all the way through.
- Progress is a flat bar in clear, distinct states (done, running, waiting, not
  yet, skipped). No big numbered circles.
- One colour a stage: intake blue, drying amber, milling green, packing
  purple, hand back and dispatch pink. A pulse only where a dryer or a line is
  running.
- The soft look (2026-12-24, after a design the owner sent, "Build it"): a
  green to cream ground, white rounded cards, a thick progress bar (stripes:
  not yet; dashed: skipped). A stage's main button has the stage's colour, in
  the panel and on that stage's own page (`MillPage lane`), so colour always
  means the stage. Text stays dark, never thin and grey. The colours are in the
  last section of `app/production.css`; `lib/mill-lanes.ts` says which step
  belongs to which stage.
- The panel has one big next-step button, then Paddy, Money, History and the
  records on one page, no tabs. The aim is the simplicity of a small mill app.
- Drying fee, milling fee and workers' fee are separate. They apply to
  customers' paddy and to the mill's own.
- Customers' paddy ends with the rice given back (ပြန်ပေး) and the fee
  collected (2026-12-24). The mill's own paddy never does: it is packed and
  dispatched.

## What is built

- `/production` is the Mill floor: `app/production/page.tsx`,
  `components/mill-floor.tsx`, `components/floor-forms.tsx`,
  `lib/mill-floor.ts`, and the last sections of `app/production.css`.
- The old Batches page, without its board, is `/production/records`.
- Loading and unloading a dryer, sending to the mill, packing and handing rice
  back open in the panel. Receive paddy and Record output stay full pages;
  saving an output opened from a card returns to that card (`?open=<number>`).
- A customer's card has five steps: weigh, dry, mill, hand back, fee. It stays
  on the floor until the rice is back and the fee is paid (stage `toCollect`),
  one card a customer. The fee may be paid before the rice goes back. "Collect
  the fee" opens `/receivables/receive` for that customer, which settles the
  invoice; `/finance/cash-receipt` does not. People without `sales.post` do not
  see the fee card.
- A customer's card leads with their name, the `CUS-` number under it. One
  search box finds a name, number or paddy type at any stage, in Burmese or
  Latin digits; when nothing unfinished matches it offers the records.
- The board holds unfinished work only. History is under Records: all batches
  (finished too, newest first), intake, drying and packing, filtered by date,
  whose paddy (own, all customers', one customer) and paddy type; packing holds
  only the mill's own rice, so it has no customer.
- Every purchase can be paid at once: the purchase invoice form and Receive
  paddy both take cash or another payment method, in full or in part.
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

## For the people who use it (owner, 2026-12-23)

Floor workers use these screens, in Burmese, often on a phone. The rules the
screens follow; keep to them when adding one:

- One main button a card: the next job, in the workers' own words. Everything
  else (money, history, records, times, operator) is folded, not removed.
- A few choices are big buttons, not a list to open. Targets are 44 px or more.
- Every stage has a line icon beside its word and colour. No emoji.
- Boxes start empty; nothing a scale or meter shows is made up. A weight worked
  out for them says so and asks for the real one.
- A button that waits says what is missing. Odd figures (moisture not lower,
  weight far from what the moisture says, yield over 75%, empty truck heavier
  than full) get a warning and can still be saved, except an impossible one.
- Space over lines: 20 px or more between cards and between the parts of one
  (owner, "I feel tight"). Say a thing once; do not fill the gap with more text.
- After a save, a sentence says what was saved and what comes next. It stays in
  the panel. A refusal in English is led by "not saved" in Burmese.
- Burmese text on the floor is 14.5 px or larger, line height 1.7.
- Motion answers a question, or it is left out: a tap presses the button in, a
  spinner turns while saving, a tick is drawn and the finished step fills when
  saved, the moved card is ringed once, a refusal nudges, what opens comes from
  where it was opened. One curve, under a third of a second for anything a
  worker waits through, plain CSS with no library, and nothing moves under
  "reduce motion". No bounce, no counting numbers.

Read for this: Medhi and others, "Designing Mobile Interfaces for Novice and
Low-Literacy Users" (pictures, local language, few levels, no typed text);
UXmatters, "UX for the Industrial Environment" (gloves, colour with a label);
Wikimedia Codex on type (Burmese needs a taller line).

## Checked on a local copy

Intake paid in cash; load, unload, plan, mill without drying; output for own
paddy and for a customer in cash, in kind and part kind; packing without empty
bags; part and full hand-back, then the fee received and the card gone; cancel; rice bags bought and paid in full in
cash. The customer invoice has a line for each fee. `node scripts/check.mjs`
holds all invariants. Type check, lint and `npm run i18n:check` pass.

`npx impeccable detect` (owner asked for it) on the floor, intake, drying,
packing and records: contrast, a name cut off, small text and a box in a box
were fixed. Left on purpose: the pulse on a running stage (the owner's idea),
the stripes that mean "skipped", and the app's typeface.

Tablet 768 x 1024, 1024 x 768 and 1180 x 820 by touch, laptop 1366 x 768 and
1440 x 900: nothing wider than the screen on any mill page; load, unload and
send to the mill done at three of them. From 1100 px the app is drawn at 85%,
so a 44 px target needs 52 px there on a touch screen.

## What is left

1. A Myanmar reader should check the wording, best by watching one worker
   record a drying job without help.
2. The owner merges the pull request (#8) after running the migration below.
3. Seen while testing, not from this work: about one page load in 150 logs a
   React hydration error (#418) in the production build, on `/inventory` and
   packing alike. The page still works. Worth its own look.

## Before it goes live

Run `npm run db:migrate` on the RiceMill database before this code is deployed:
the pages read the new columns. Never use the Phone databases (see `CLAUDE.md`).

`npm ci` works with Node 24, as in CI. With npm 10 it stops on a missing
`@swc/helpers` entry; `npm install --no-package-lock` works there.

A new, empty database hangs on the first page while sign-in is off and no user
exists (`ownerUser` in `lib/auth-core.ts`). It was so before this work: create
the first administrator at `/login` first.

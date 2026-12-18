// Example receivables and payables on the RiceMill dev database, so the AR/AP
// aging, statements and balance sheet have something to show: what buyers,
// toll customers and suppliers owed at the cutover (1 Dec 2026), and two rice
// and bran sales on credit since. Example figures for the owner to replace.
// Runs again safely: the opening is posted once per company, and each sale is
// skipped when its reference is already there.
//
//   npx tsx --env-file=.env scripts/seed-mill-balances.mts
//
// Needs scripts/seed-mill-examples.mts first (partners and items).
if (!(process.env.DATABASE_URL ?? "").includes("ep-raspy-pine")) {
  throw new Error("Refusing: this seeds only the RiceMill dev database (ep-raspy-pine).");
}
const { sql } = await import("../lib/db");
const { postOpeningBatch, postSaleWithDelivery } = await import("../lib/posting");

const [co] = await sql`select id from company order by created_at limit 1`;
const C = co.id as string;
const [branch] = await sql`select id from location where company_id = ${C} and parent_id is null and is_active order by code limit 1`;
const [wh] = await sql`select id from location where company_id = ${C} and code = 'MAIN-WH'`;
const partner = Object.fromEntries((await sql`select code, id from business_partner where company_id = ${C}`).map((r) => [r.code, r.id as string]));
const item = Object.fromEntries((await sql`select code, id from item where company_id = ${C}`).map((r) => [r.code, r.id as string]));

// [partner, their invoice no, amount MMK, invoice date] — dates spread so the aging buckets fill.
const receivables: [string, string, number, string][] = [
  ["BUY-001", "SM-2410-118", 3_250_000, "2026-10-20"],
  ["BUY-001", "SM-2411-061", 1_980_000, "2026-11-22"],
  ["BUY-002", "SM-2411-034", 5_800_000, "2026-11-15"],
  ["BUY-003", "SM-2409-207", 1_450_000, "2026-09-28"],
  ["BUY-005", "SM-2411-090", 9_600_000, "2026-11-26"],
  ["BUY-101", "BR-2411-012", 420_000, "2026-11-08"],
  ["BUY-102", "BR-2410-044", 1_135_000, "2026-10-12"],
  ["TOL-002", "FEE-2411-007", 66_600, "2026-11-28"],
];
const payables: [string, string, number, string][] = [
  ["SUP-001", "ကျော်-၁၁/၂၅", 2_100_000, "2026-11-25"],
  ["SUP-003", "မြ-၁၁၀", 4_350_000, "2026-11-10"],
  ["SUP-005", "ဝင်း-၀၃၈", 2_760_000, "2026-11-18"],
  ["SUP-101", "INV-7741", 780_000, "2026-10-30"],
  ["SUP-102", "D-2211", 365_000, "2026-11-20"],
  ["SUP-103", "SP-0915", 1_240_000, "2026-09-15"],
];

const [batch] = await sql`select 1 from opening_batch where company_id = ${C} limit 1`;
if (batch) {
  console.log("  opening balances already posted");
} else {
  const line = ([p, ref, amount, invoiceDate]: [string, string, number, string]) => {
    if (!partner[p]) throw new Error(`No partner ${p}: run seed-mill-examples.mts first`);
    return { partnerId: partner[p], reference: ref, amount, invoiceDate, locationId: branch.id as string };
  };
  const r = await postOpeningBatch({
    companyId: C, cutoverDate: "2026-12-01", memo: "Example opening: receivables and payables",
    receivables: receivables.map(line), payables: payables.map(line),
  });
  console.log("  opening posted:", r);
}

// Sales on credit since the cutover: rice to a Yangon wholesaler, bran to a poultry farm.
const sales: [string, string, string, number, number, number][] = [
  ["EX-RICE-001", "BUY-002", "RC-001", 400, 2800, 30],
  ["EX-BRAN-001", "BUY-101", "BP-003", 200, 600, 15],
];
const today = new Date().toISOString().slice(0, 10);
for (const [reference, p, code, qty, price, days] of sales) {
  const [have] = await sql`select 1 from document where company_id = ${C} and reference = ${reference} and status = 'POSTED'`;
  if (have) continue;
  const due = new Date(Date.parse(`${today}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
  const r = await postSaleWithDelivery({
    companyId: C, partnerId: partner[p], locationId: wh.id as string, docDate: today, dueDate: due,
    memo: null, reference, lines: [{ itemId: item[code], qty, unitPrice: price }],
  });
  console.log("  sale posted:", r.docNo, reference);
}
await sql.end();

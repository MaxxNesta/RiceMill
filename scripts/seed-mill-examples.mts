// Example rice-mill master data on the RiceMill dev database: units, categories
// routed to their own stock and income accounts, paddy varieties with their
// basket weight, rice and by-products with their bag, a milling fee, and a few
// farmers, toll customers and rice buyers. All figures are examples for the
// owner to replace. Runs again safely: anything already there is left alone.
//
//   npx tsx --env-file=.env scripts/seed-mill-examples.mts
import postgres from "postgres";

const url = process.env.DATABASE_URL ?? "";
if (!url.includes("ep-raspy-pine")) throw new Error("Refusing: this seeds only the RiceMill dev database (ep-raspy-pine).");
const sql = postgres(url, { max: 1 });

const [co] = await sql`select id from company order by created_at limit 1`;
if (!co) throw new Error("No company: run scripts/bootstrap.mjs first.");
const C = co.id as string;

await sql.begin(async (tx) => {
  // Units: setup makes these for a new company; an older one gets them here.
  const [kg] = await tx`select id from uom where company_id = ${C} and code = 'KG'`;
  await tx`
    insert into uom (company_id, code, name, name_my, whole_numbers, ref_uom_id, ref_qty) values
      (${C}, 'TIN', 'Basket', 'တင်း', false, null, null),
      (${C}, 'BAG', 'Bag', 'အိတ်', true, null, null),
      (${C}, 'LB', 'Pound', 'ပေါင်', false, ${kg.id}, 0.45359237)
    on conflict (company_id, code) do nothing`;
  const uom = Object.fromEntries((await tx`select code, id from uom where company_id = ${C}`).map((r) => [r.code, r.id]));

  // Categories, each with the stock account (and income account) it posts to.
  // None is Not for sale: a not-for-sale category holds no stock (0268), and
  // paddy and bags are stock.
  const groups: [string, string, string, boolean, string, string | null][] = [
    ["PD", "Paddy", "စပါး", false, "1311", null],
    ["RC", "Rice", "ဆန်", false, "1312", null],
    ["BP", "By-products", "ဘေးထွက်ပစ္စည်း", false, "1313", "4160"],
    ["PK", "Packing", "ထုပ်ပိုးပစ္စည်း", false, "1314", null],
    ["SV", "Mill services", "စက်ရုံ ဝန်ဆောင်မှု", false, "1310", "4150"],
  ];
  const gid: Record<string, string> = {};
  for (const [seg, name, my, buyOnly, inv, rev] of groups) {
    const [{ code }] = await tx`select fn_compose_group_code(null, ${seg}) as code`;
    await tx`
      insert into item_group (company_id, parent_id, segment, code, name, name_my, purchase_only)
      values (${C}, null, ${seg}, ${code}, ${name}, ${my}, ${buyOnly})
      on conflict do nothing`;
    const [g] = await tx`update item_group set purchase_only = ${buyOnly} where company_id = ${C} and code = ${code} returning id`;
    gid[seg] = g.id;
    const route = async (role: string, acct: string) => {
      const [a] = await tx`select id from account where company_id = ${C} and code = ${acct}`;
      await tx`
        insert into account_determination (company_id, role, item_group_id, account_id)
        select ${C}, ${role}, ${g.id}, ${a.id}
        where not exists (select 1 from account_determination
                           where company_id = ${C} and role = ${role} and item_group_id = ${g.id}
                             and partner_id is null and location_id is null)`;
    };
    if (seg !== "SV") await route("INVENTORY", inv);
    if (rev) await route("REVENUE", rev);
  }

  // Products: [category, serial, name, Myanmar name, stocked, pack unit, kg in one pack, sale price per kg]
  const items: [string, string, string, string, boolean, string | null, number | null, number | null][] = [
    ["PD", "001", "Paddy - Paw San", "စပါး - ပေါ်ဆန်း", true, "TIN", 20.9, null],
    ["PD", "002", "Paddy - Manawthukha", "စပါး - မနောသုခ", true, "TIN", 20.4, null],
    ["PD", "003", "Paddy - Shwebo", "စပါး - ရွှေဘို", true, "TIN", 20.6, null],
    ["RC", "001", "White rice A", "ဆန်ဖြူ A", true, "BAG", 48, 2800],
    ["RC", "002", "White rice B", "ဆန်ဖြူ B", true, "BAG", 48, 2400],
    ["BP", "001", "Broken rice A1", "ဆန်ကွဲ A1", true, "BAG", 48, 1500],
    ["BP", "002", "Broken rice B1", "ဆန်ကွဲ B1", true, "BAG", 48, 1200],
    ["BP", "003", "Fine bran", "ဖွဲနု", true, "BAG", 40, 600],
    ["BP", "004", "Husk", "စပါးခွံ", true, null, null, 60],
    ["PD", "004", "Paddy - Sin Thu Kha", "စပါး - ဆင်းသုခ", true, "TIN", 20.5, null],
    ["PD", "005", "Paddy - Ayeyar Min", "စပါး - ဧရာမင်း", true, "TIN", 20.6, null],
    ["PD", "006", "Paddy - Emata", "စပါး - ဧည့်မထ", true, "TIN", 20.4, null],
    ["RC", "003", "Paw San Hmwe rice", "ပေါ်ဆန်းမွှေး ဆန်", true, "BAG", 48, 4200],
    ["RC", "004", "Shwebo Paw San rice", "ရွှေဘို ပေါ်ဆန်း ဆန်", true, "BAG", 48, 3600],
    ["RC", "005", "Manawthukha rice", "မနောသုခ ဆန်", true, "BAG", 48, 2300],
    ["RC", "006", "Sin Thu Kha rice", "ဆင်းသုခ ဆန်", true, "BAG", 48, 2200],
    ["RC", "007", "Emata 25% broken (export)", "ဧည့်မထ ၂၅% (ပြည်ပ)", true, "BAG", 48, 2000],
    ["BP", "005", "Coarse bran", "ဖွဲကြမ်း", true, "BAG", 40, 300],
    ["BP", "006", "Small broken rice", "ဆန်ကွဲနု", true, "BAG", 48, 900],
    ["PK", "001", "Rice bag 48 kg", "ဆန်အိတ် ၄၈ ကီလို", true, null, null, null],
    ["PK", "002", "Rice bag 24 kg", "ဆန်အိတ် ၂၄ ကီလို", true, null, null, null],
    ["PK", "004", "Rice bag 12 kg", "ဆန်အိတ် ၁၂ ကီလို", true, null, null, null],
    ["PK", "005", "Rice bag 6 kg", "ဆန်အိတ် ၆ ကီလို", true, null, null, null],
    ["PK", "003", "Bag sewing thread", "အိတ်ချုပ်ကြိုး", true, null, null, null],
    ["SV", "001", "Milling fee", "ကြိတ်ခ", false, null, null, null],
    // Coded by hand, as rm0009 adds them to a mill that has the milling fee.
    ["SV", "SV-DRY", "Drying fee", "အခြောက်ခံခ", false, null, null, null],
    ["SV", "SV-LABOUR", "Workers' fee", "အလုပ်သမားခ", false, null, null, null],
  ];
  // Empty bags are counted in pieces (rm0006); the thread is weighed.
  const emptyBag = (seg: string, serial: string) => seg === "PK" && serial !== "003";
  const [level] = await tx`select id from price_level where company_id = ${C} order by sort_order limit 1`;
  for (const [seg, serial, name, my, stocked, pack, factor, price] of items) {
    const [have] = await tx`select id from item where company_id = ${C} and item_group_id = ${gid[seg]} and serial = ${serial}`;
    if (have) { await tx`update item set is_stocked = ${stocked} where id = ${have.id} and is_stocked <> ${stocked}`; continue; }
    const [it] = await tx`
      insert into item (company_id, item_group_id, serial, code_is_manual, name, name_my, base_uom_id,
                        is_stocked, identity, valuation_method)
      values (${C}, ${gid[seg]}, ${serial}, ${serial.startsWith("SV-")}, ${name}, ${my}, ${emptyBag(seg, serial) ? uom.PC : uom.KG}, ${stocked}, 'NONE', 'FIFO')
      returning id`;
    if (pack) await tx`insert into item_uom (company_id, item_id, uom_id, factor) values (${C}, ${it.id}, ${uom[pack]}, ${factor})`;
    if (price && level) {
      await tx`insert into item_price (company_id, item_id, price_level_id, uom_id, currency, price)
               values (${C}, ${it.id}, ${level.id}, ${uom.KG}, 'MMK', ${price})`;
    }
  }

  // Partners: farmers and brokers who sell paddy, the mill's other suppliers,
  // customers who mill their own paddy, and buyers of rice and by-products.
  // [code, name, customer, supplier, terms days, credit limit, township (MIMU name), phone, contact, notes]
  const partners: [string, string, boolean, boolean, number, number | null, string, string, string | null, string][] = [
    ["SUP-001", "ဦးကျော်ဝင်း", false, true, 7, null, "Shwebo", "09-402 118 735", null, "တောင်သူ၊ ပေါ်ဆန်း"],
    ["SUP-002", "ဦးထွန်းအောင်", false, true, 7, null, "Kanbalu", "09-781 224 503", null, "တောင်သူ၊ မနောသုခ"],
    ["SUP-003", "ဒေါ်မြ (ပွဲစား)", false, true, 15, null, "Shwebo", "09-254 870 116", null, "စပါးပွဲစား၊ ရွာ ၁၂ ရွာမှ စုဝယ်"],
    ["SUP-004", "ဦးအောင်မြင့်", false, true, 7, null, "Tabayin", "09-973 016 442", null, "တောင်သူ၊ ဆင်းသုခ"],
    ["SUP-005", "ကိုဝင်းနိုင် (ပွဲစား)", false, true, 15, null, "Monywa", "09-445 309 871", null, "စပါးပွဲစား"],
    ["SUP-006", "ဒေါ်သီတာ", false, true, 0, null, "Shwebo", "09-260 553 917", null, "တောင်သူ၊ ငွေချေ"],
    ["SUP-101", "ရွှေအိတ် ထုပ်ပိုးပစ္စည်း", false, true, 30, null, "Chanayethazan", "02-4 071 552", "ကိုမင်းထက်", "ဆန်အိတ်နှင့် အိတ်ချုပ်ကြိုး"],
    ["SUP-102", "ငွေကြယ်ပွင့် ဆီဆိုင်", false, true, 15, null, "Shwebo", "09-791 446 208", null, "အခြောက်ခံစက် လောင်စာ ဒီဇယ်"],
    ["SUP-103", "စက်မှု အပိုပစ္စည်း စတိုး", false, true, 30, null, "Chanayethazan", "09-420 335 914", "ဦးဇော်", "ရော်ဘာလိပ်၊ ဆန်ချေးစက် အပိုပစ္စည်း"],
    ["TOL-001", "ဒေါ်လှမြင့်", true, false, 0, null, "Shwebo", "09-402 773 160", null, "ကိုယ်ပိုင်စပါး ကြိတ်ခိုင်း"],
    ["TOL-002", "ဦးသန်းဌေး", true, false, 7, null, "Kanbalu", "09-256 118 094", null, "ကိုယ်ပိုင်စပါး ကြိတ်ခိုင်း"],
    ["TOL-003", "ဦးစိုးလင်း", true, false, 0, null, "Shwebo", "09-781 905 337", null, "ကိုယ်ပိုင်စပါး ကြိတ်ခိုင်း"],
    ["TOL-004", "ဒေါ်ခင်စန်း", true, false, 0, null, "Tabayin", "09-973 552 618", null, "ကိုယ်ပိုင်စပါး ကြိတ်ခိုင်း"],
    ["TOL-005", "ဦးဘဟိန်း", true, false, 7, null, "Monywa", "09-445 016 729", null, "ကိုယ်ပိုင်စပါး ကြိတ်ခိုင်း"],
    ["BUY-001", "ရွှေမြို့တော် ဆန်ဒိုင်", true, false, 30, 15_000_000, "Chanayethazan", "09-402 660 381", "ဦးမောင်မောင်", "ဆန်လက်ကား"],
    ["BUY-002", "ရန်ကုန် ဆန်လက်ကား", true, false, 30, 25_000_000, "Mayangone", "09-254 337 902", "ဒေါ်နီနီ", "ဘုရင့်နောင် ဆန်ပွဲရုံ"],
    ["BUY-003", "မန္တလေး ဆန်ပွဲရုံ", true, false, 30, 10_000_000, "Mahaaungmyay", "09-781 440 615", "ကိုကျော်စွာ", "ဆန်လက်ကား"],
    ["BUY-004", "ဇေယျာ ဆန်ဆိုင်", true, false, 15, 3_000_000, "Shwebo", "09-260 118 447", null, "ဆန်လက်လီ"],
    ["BUY-005", "ရွှေလင်ပန်း ကုန်သွယ်ရေး", true, false, 45, 40_000_000, "Dagon Myothit (North)", "09-973 440 228", "ဦးအောင်ကို", "ပြည်ပတင်ပို့ ဆန် (ဧည့်မထ)"],
    ["BUY-101", "ရွှေကြက် မွေးမြူရေးခြံ", true, false, 15, 2_000_000, "Shwebo", "09-791 225 604", null, "ဖွဲနု ဝယ်သူ"],
    ["BUY-102", "အောင်ပင်လယ် တိရစ္ဆာန်အစာ စက်ရုံ", true, false, 15, 5_000_000, "Chanayethazan", "09-420 778 351", "ကိုသက်နိုင်", "ဆန်ကွဲနှင့် ဖွဲ ဝယ်သူ"],
  ];
  for (const [code, name, cust, supp, terms, limit, tw, phone, contact, notes] of partners) {
    const [pl] = await tx`select code, region, city, name from mm_place where name = ${tw} and kind = 'TOWNSHIP'`;
    const [place, township, region, city] = pl ? [pl.code, pl.name, pl.region, pl.city] : [null, null, null, null];
    await tx`
      insert into business_partner (company_id, code, name, is_customer, is_supplier, payment_terms_days,
                                    credit_limit, place_code, township, region, city, phone, contact_person, notes)
      values (${C}, ${code}, ${name}, ${cust}, ${supp}, ${terms}, ${limit}, ${place}, ${township}, ${region}, ${city}, ${phone}, ${contact}, ${notes})
      on conflict (company_id, code) do update set
        payment_terms_days = excluded.payment_terms_days, credit_limit = excluded.credit_limit,
        place_code = coalesce(business_partner.place_code, excluded.place_code), township = coalesce(business_partner.township, excluded.township),
        region = coalesce(business_partner.region, excluded.region), city = coalesce(business_partner.city, excluded.city),
        phone = coalesce(business_partner.phone, excluded.phone), contact_person = coalesce(business_partner.contact_person, excluded.contact_person),
        notes = coalesce(business_partner.notes, excluded.notes)`;
  }
});

const counts = await sql`
  select (select count(*)::int from item where company_id = ${C}) as items,
         (select count(*)::int from business_partner where company_id = ${C}) as partners,
         (select count(*)::int from uom where company_id = ${C}) as units`;
console.log("  mill examples in place:", counts[0]);
await sql.end();

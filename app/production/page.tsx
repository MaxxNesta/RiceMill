import Link from "next/link";
import { Plus, ArrowUpRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { BATCHES, COLUMNS, BAG_KG, balance, TODAY, RECOVERY_30D, RECOVERY_TARGET, OUTPUT_TODAY, OUTPUT_BLOCKS, CUSTOMERS, stageLot, lotNo, paddyLot, factoryLive, namedDays } from "@/lib/production-preview";
import { OwnerPill, MillPage, YieldStrip, Num, Card, Hint } from "@/components/production-bits";
import { ProductionKpis } from "@/components/production-kpis";

/**
 * Production: what needs someone now, the lanes every lot moves through,
 * today's figures, and the milled batches with their yield. PREVIEW on
 * sample data (lib/production-preview.ts).
 */
export default function Production() {
  const t = useTranslations("mill");
  const locale = useLocale();
  const today = BATCHES.filter((b) => b.date === "2026-12-17");
  const received = today.reduce((s, b) => s + b.tins, 0);
  const last7 = RECOVERY_30D.slice(-7).reduce((s, v) => s + v, 0) / 7;
  const bags = Math.round(TODAY.riceKgToday / BAG_KG);
  const blocks = OUTPUT_BLOCKS.map((bl, i) => {
    const kg = OUTPUT_TODAY.slice(i * 12, i * 12 + 12).reduce((s, v) => s + v, 0);
    return { ...bl, kg, delta: Math.round(((kg - bl.plan) / bl.plan) * 100) };
  });
  const kg = (v: number) => Math.round(v).toLocaleString("en-US");
  // What is waiting on a person, most urgent first: approving weights holds up the rest.
  const todo = [
    ...BATCHES.filter((b) => b.stage === "REVIEW").map((b) => {
      const bal = balance(b)!;
      return { hot: true, lot: stageLot(b), title: t("todo.approve"), big: { v: bal.yield.rice, d: 1, unit: "%" }, line: t("todo.approveSub", { kg: kg(bal.rice) }), href: `/production/${b.no}#yield` };
    }),
    ...BATCHES.filter((b) => b.stage === "READY_TO_MILL").map((b) => ({ hot: false, lot: stageLot(b), title: t("todo.mill"), big: { v: b.dryKg ?? b.paddyKg, d: 0, unit: t("unit.kg") }, line: b.variety, href: "/production/new" })),
    ...BATCHES.filter((b) => b.stage === "READY_TO_PACK").map((b) => ({ hot: false, lot: stageLot(b), title: t("todo.pack"), big: { v: Math.round((balance(b)?.rice ?? 0) / BAG_KG), d: 0, unit: t("unit.bags") }, line: b.variety, href: `/production/${b.no}` })),
    ...CUSTOMERS.filter((c) => c.riceDueKg > 0).map((c) => ({ hot: false, lot: { kind: "cus", no: c.name }, title: t("todo.rice"), big: { v: c.riceDueKg, d: 0, unit: t("unit.kg") }, line: "", href: "/production/customers" })),
    ...BATCHES.filter((b) => b.stage === "WEIGH_IN").map((b) => ({ hot: false, lot: stageLot(b), title: t("todo.weigh"), big: { v: b.tins, d: 0, unit: t("unit.tins") }, line: b.variety, href: `/production/${b.no}` })),
  ].slice(0, 4);

  return (
    <MillPage tab="production">
      <header className="ml-top">
        <div>
          <h1>{t("prod.title")} <Hint text={`${t("prod.lead")} ${t("previewTitle")}`} /></h1>
        </div>
        <nav className="ml-rec" aria-label={t("form.record")}>
          {[["intake", "/production/intake", "k-pur"], ["dry", "/production/drying", "k-dry"], ["mill", "/production/new", "k-mil"], ["out", "/production/output", "k-fg"]].map(([k, href, c]) => (
            <Link key={k} href={href} className={c}><Plus size={15} aria-hidden="true" /> {t(`rec.${k}`)}</Link>
          ))}
          <Link href="/finance/cash-payment" className="ml-rec-bills">{t("rec.bills")}</Link>
        </nav>
      </header>

      <section className="ml-todo" aria-labelledby="todo-h">
        <h2 id="todo-h" className="ml-sec">{t("todo.title")}</h2>
        {todo.length === 0 ? <p className="ml-quiet">{t("todo.clear")}</p> : (
          <ul>
            {todo.map((x) => (
              <li key={x.lot.no + x.title}>
                <Link href={x.href} className={`k-${x.lot.kind}${x.hot ? " hot" : ""}`}>
                  <b>{x.title}</b>
                  <span className="ml-todo-big"><Num v={x.big.v} d={x.big.d} unit={x.big.unit} /></span>
                  <span className="ml-todo-line"><span className="ml-todo-no">{x.lot.no}</span>{x.line && ` ${x.line}`}</span>
                  <ArrowUpRight size={16} aria-hidden="true" className="ml-todo-go" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="ml-flow" aria-label={t("prod.floor")}>
        {COLUMNS.map((c) => {
          const list = BATCHES.filter((b) => c.stages.includes(b.stage));
          return (
            <div key={c.key} className={`ml-lane p-${c.key}`}>
              <h2><span className="ml-lane-dot" aria-hidden="true" />{t(`column.${c.key}`)}<span className="ml-count">{list.length}</span></h2>
              {list.map((b) => {
                const bal = balance(b), lot = stageLot(b), hot = b.stage === "REVIEW";
                return (
                  <Link key={b.no} href={`/production/${b.no}`} className={`ml-token k-${lot.kind}${hot ? " hot" : ""}`}>
                    <span className="ml-token-head">
                      <span className="ml-token-no">{lot.no}</span>
                      {bal && b.out && <span className="ml-token-rec">{bal.yield.rice.toFixed(0)}%</span>}
                    </span>
                    {/* the one figure that matters at this step: paddy in tins until it is milled, then rice in kilograms */}
                    <span className="ml-token-big">{bal && b.out ? <Num v={bal.rice} unit={t("unit.kg")} /> : <Num v={b.tins} unit={t("unit.tins")} />}</span>
                    <span className="ml-token-what">{b.variety}{b.owner !== "OWN" && <> <OwnerPill b={b} /></>}</span>
                    <span className="ml-token-fig">{t(`stage.${b.stage}`)}</span>
                    {hot && <span className="ml-token-flag">{t("prod.needsApproval")}</span>}
                  </Link>
                );
              })}
              {list.length === 0 && <p className="ml-quiet">{t("prod.nothing")}</p>}
            </div>
          );
        })}
      </section>

      <ProductionKpis d={{
        paddy: { tins: received, kg: today.reduce((s, b) => s + b.paddyKg, 0), lots: today.filter((b) => ["WEIGH_IN", "PADDY_STORE", "DRYING", "READY_TO_MILL", "MILLING", "REVIEW", "READY_TO_PACK", "PACKED"].includes(b.stage)).map((b) => ({
          no: lotNo(paddyLot(b), b.no), kind: paddyLot(b), variety: b.variety, tins: b.tins, customer: b.customer ?? null, href: `/production/${b.no}` })) },
        recovery: { avg7: last7, target: RECOVERY_TARGET, series: RECOVERY_30D, xLabels: ["Nov 18", "Nov 28", "Dec 8", t("prod.today")] },
        line: { kg: TODAY.riceKgToday, planKg: OUTPUT_BLOCKS.reduce((s, b) => s + b.plan, 0), series: OUTPUT_TODAY, blocks },
        bagged: { today: bags, target: TODAY.targetBags, days: namedDays(factoryLive().bags, locale === "my" ? "my-MM" : "en-GB") },
      }} />

      <Card title={t("prod.every")} className="ml-register">
        <ul id="every-batch">
          {BATCHES.filter((b) => b.out).map((b) => {
            const bal = balance(b);
            return (
              <li key={b.no}>
                <Link href={`/production/${b.no}`}>
                  <span className="ml-reg-no">{b.no}<small>{b.date === "2026-12-17" ? t("prod.today") : t("prod.yesterday")}</small></span>
                  <span className="ml-reg-who">{b.variety}<small>{b.owner === "OWN" ? t("ownPaddy") : t("forCustomer", { name: b.customer ?? "" })}</small></span>
                  <span className="ml-reg-strip">
                    {bal && b.out && <YieldStrip out={b.out} input={bal.input} />}
                  </span>
                  <span className="ml-reg-rec">{bal ? `${bal.yield.rice.toFixed(1)}%` : ""}</span>
                  <span className={`ml-stage${b.stage === "REVIEW" ? " hot" : b.stage === "DISPATCHED" ? " done" : ""}`}>{t(`stage.${b.stage}`)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
        <p className="ml-legend-line">
          {(["head", "broken", "bran", "husk", "loss"] as const).map((p) => <span key={p}><span className={`ml-key ${p}`} />{t(`partShort.${p}`)} </span>)}
        </p>
      </Card>
    </MillPage>
  );
}

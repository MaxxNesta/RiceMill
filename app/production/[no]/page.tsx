import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft, Check, RotateCcw, AlertTriangle } from "lucide-react";
import { batch, lotNo, paddyLot, type LotKind, balance, costSplit, dryingCurve, BYPRODUCT_PRICE, BAG_KG } from "@/lib/production-preview";
import { Hint, OwnerPill, MillPage, YieldStrip, Num, Card, TRACK, AT, spark } from "@/components/production-bits";
import { KpiBoard } from "@/components/kpi-board";
import { BatchSteps, type BatchStep } from "@/components/batch-steps";
import { LineChart } from "@/components/mill-chart";

const kg = (v: number) => Math.round(v).toLocaleString("en-US");
const mmk = (v: number) => Math.round(v).toLocaleString("en-US");

/** Which step each logged event belongs to, and which building on the factory view does the step. */
const EVENT_STEP: Record<string, string> = {
  planned: "weigh", scheduled: "weigh", received: "weigh", dryStart: "drying", dryEnd: "drying",
  millStart: "milling", output: "milling", milled: "milling", approved: "review", packed: "packing",
  dispatched: "dispatch", returned: "dispatch",
};
const STATION: Record<string, string> = {
  weigh: "weigh", paddy: "paddy", drying: "dryer", milling: "mill", review: "mill", packing: "pack", dispatch: "dispatch",
};

/** One batch: where it is, where the weight went, and what the rice cost or what the mill earned. PREVIEW on sample data. */
export default async function Batch({ params }: { params: Promise<{ no: string }> }) {
  const { no } = await params;
  const b = batch(no);
  if (!b) notFound();
  const t = await getTranslations("mill");
  const bal = balance(b);
  const cost = costSplit(b);
  const curve = dryingCurve(b);
  const own = b.owner === "OWN";
  const fee = b.feePerTin ? b.tins * b.feePerTin : 0;
  const keptBroken = b.out ? b.out.broken * BYPRODUCT_PRICE.broken : 0;
  const keptBran = b.out ? b.out.bran * BYPRODUCT_PRICE.bran : 0;
  const dryAt = curve ? curve.findIndex((v) => v <= 14) : -1;
  const customer = b.customer ?? "";
  const customers = { label: t("tab.customers"), href: "/production/customers" };
  const yieldCard = { label: t("step.yield"), href: "#yield" };
  const facts: Record<string, string | null> = {
    weigh: `${kg(b.tins)} ${t("unit.tins")}, ${t("batch.atMoisture", { kg: kg(b.paddyKg), m: b.moisture })}`,
    paddy: own ? t("batch.boughtFrom", { variety: b.variety, name: b.supplier ?? "" }) : t("batch.milledFor", { variety: b.variety, name: customer }),
    drying: b.dryKg ? t("batch.driedOff", { kg: kg(b.paddyKg - b.dryKg) }) : null,
    milling: bal ? t("batch.riceBags", { kg: kg(bal.rice), bags: (bal.rice / BAG_KG).toFixed(1) }) : null,
    review: bal ? (bal.unexplained === 0 ? t("batch.balanced") : t("batch.unexplained", { kg: kg(Math.abs(bal.unexplained)) })) : null,
    packing: null,
    dispatch: null,
  };
  const links: Record<string, BatchStep["links"]> = {
    weigh: [{ label: t("act.intake"), href: "/production/intake" }, ...(own ? [] : [customers])],
    paddy: [{ label: t("act.stock"), href: "/inventory" }],
    drying: [...(curve ? [{ label: t("batch.moisture"), href: "#moisture" }] : []), { label: t("act.dry"), href: "/production/drying" }],
    milling: b.out ? [yieldCard] : [{ label: t("act.batches"), href: "/production" }],
    review: b.out ? [yieldCard, { label: own ? t("batch.cost") : t("batch.earns"), href: "#money" }] : [],
    packing: [{ label: t("act.output"), href: "/production/output" }, { label: t("act.moves"), href: "/inventory/movements" }],
    dispatch: [own ? { label: t("act.deliver"), href: "/sales/deliver" } : customers],
  };
  const stepLot: Record<string, LotKind | null> = {
    weigh: paddyLot(b), paddy: paddyLot(b), drying: "dry", milling: "mil", review: "mil", packing: "fg", dispatch: "fg",
  };
  const steps: BatchStep[] = TRACK.map((key, i) => ({
    key,
    state: i < AT[b.stage] ? "done" : i === AT[b.stage] ? "now" : "next",
    station: STATION[key],
    events: b.history.filter(([, what]) => EVENT_STEP[what] === key).map(([at, what, v]) => ({ at, text: t(`batch.event.${what}`, { v: v ?? "" }) })),
    fact: i <= AT[b.stage] ? facts[key] : null,
    lot: stepLot[key] ? { kind: stepLot[key]!, label: t(`lot.${stepLot[key]}`), no: lotNo(stepLot[key]!, b.no) } : null,
    links: links[key],
  }));

  const n1 = (v: number) => v.toFixed(1);
  const PARTS = ["head", "broken", "bran", "husk", "loss"] as const;
  const tiles = [
    {
      key: "recovery", anchor: "yield", label: t("prod.recovery"),
      big: bal ? <>{n1(bal.yield.rice)}<i>%</i></> : "–",
      sub: bal ? t("batch.riceBags", { kg: kg(bal.rice), bags: (bal.rice / BAG_KG).toFixed(1) }) : t("batch.notMilled"),
      mini: b.out ? <span className="pk-split parts">{PARTS.map((k) => <i key={k} className={k} style={{ flexGrow: b.out![k] }} />)}</span> : undefined,
      panel: <>
        <div className="pk-head"><h2>{t("batch.wentTitle", { kg: bal ? kg(bal.input) : kg(b.paddyKg) })}</h2></div>
        {bal && b.out ? (
          <>
            <YieldStrip out={b.out} input={bal.input} big customer={own ? undefined : customer} />
            <p className={`ml-balance ${bal.unexplained === 0 ? "ok" : "bad"}`}>
              {bal.unexplained === 0
                ? <><Check size={16} aria-hidden="true" /> {t("batch.balanced")}</>
                : <><AlertTriangle size={16} aria-hidden="true" /> {t("batch.unexplained", { kg: kg(Math.abs(bal.unexplained)) })}</>}
            </p>
          </>
        ) : <p className="ml-quiet">{t("batch.notWeighed")}</p>}
</>,
    },
    {
      key: "money", anchor: "money", label: own ? t("batch.cost") : t("batch.earns"),
      big: own ? (cost && b.out ? <>{mmk(cost.perBag)}<i>{t("unit.mmk")}</i></> : "–") : (b.out ? <>{mmk(fee + keptBroken + keptBran)}<i>{t("unit.mmk")}</i></> : "–"),
      sub: own ? (cost && b.out ? t("batch.perBag", { bag: BAG_KG, kg: mmk(cost.perKg) }) : t("batch.costLater")) : (b.out ? t("batch.feeLine", { tins: kg(b.tins), price: kg(b.feePerTin ?? 0) }) : t("batch.feeLater")),
      mini: own && cost && b.out ? <span className="pk-split parts">{(["head", "broken", "bran", "husk"] as const).map((k) => <i key={k} className={k} style={{ flexGrow: k === "head" ? cost.rice : cost[k] }} />)}</span> : undefined,
      panel: <>
        <div className="pk-head"><h2>{own ? t("batch.cost") : t("batch.earns")} <Hint text={own ? t("batch.costNote") : t("batch.custNote", { name: customer })} /></h2></div>
        {own && cost && b.out ? (
          <>
            <p className="ml-fig"><Num v={Math.round(cost.perBag)} unit={t("unit.mmk")} /><span className="ml-cap">{t("batch.perBag", { bag: BAG_KG, kg: mmk(cost.perKg) })}</span></p>
            <div className="ml-costbar" role="img" aria-label={t("batch.costBar")}>
              <span className="ml-seg head" style={{ flexGrow: cost.rice }} />
              <span className="ml-seg broken" style={{ flexGrow: cost.broken }} />
              <span className="ml-seg bran" style={{ flexGrow: cost.bran }} />
              <span className="ml-seg husk" style={{ flexGrow: cost.husk }} />
            </div>
            <dl className="ml-sum">
              <div><dt>{t("batch.paddyLine", { tins: kg(b.tins), price: kg(b.costPerTin!) })}</dt><dd>{mmk(cost.paddy)}</dd></div>
              <div><dt><span className="ml-key broken" />{t("batch.brokenLine", { kg: kg(b.out.broken), price: BYPRODUCT_PRICE.broken })}</dt><dd>−{mmk(cost.broken)}</dd></div>
              <div><dt><span className="ml-key bran" />{t("batch.branLine", { kg: kg(b.out.bran), price: BYPRODUCT_PRICE.bran })}</dt><dd>−{mmk(cost.bran)}</dd></div>
              <div><dt><span className="ml-key husk" />{t("batch.huskLine", { kg: kg(b.out.husk), price: BYPRODUCT_PRICE.husk })}</dt><dd>−{mmk(cost.husk)}</dd></div>
              <div className="tot"><dt><span className="ml-key head" />{t("batch.carries")}</dt><dd>{mmk(cost.rice)} {t("unit.mmk")}</dd></div>
            </dl>
          </>
        ) : !own && b.out ? (
          <>
            <p className="ml-fig"><Num v={fee + keptBroken + keptBran} unit={t("unit.mmk")} /></p>
            <dl className="ml-sum">
              <div><dt>{t("batch.feeLine", { tins: kg(b.tins), price: kg(b.feePerTin!) })}</dt><dd>{mmk(fee)}</dd></div>
              <div><dt><span className="ml-key broken" />{t("batch.brokenKept", { kg: kg(b.out.broken) })}</dt><dd>{mmk(keptBroken)}</dd></div>
              <div><dt><span className="ml-key bran" />{t("batch.branKept", { kg: kg(b.out.bran) })}</dt><dd>{mmk(keptBran)}</dd></div>
              <div className="tot"><dt><span className="ml-key head" />{t("batch.riceBack", { name: customer })}</dt><dd>{kg(b.out.head)} {t("unit.kg")}</dd></div>
            </dl>
          </>
        ) : <p className="ml-quiet">{own ? t("batch.costLater") : t("batch.feeLater")}</p>}
</>,
    },
    {
      key: "moisture", anchor: "moisture", label: t("batch.moisture"),
      big: curve ? <>{n1(curve[curve.length - 1])}<i>%</i></> : "–",
      sub: curve ? t("batch.fromTarget", { from: n1(curve[0]) }) : t("batch.notDried"),
      mini: curve ? <svg viewBox="0 0 120 30" preserveAspectRatio="none"><path className="ln" d={spark(curve, 120, 30, 12, 20)} /><line x1="0" x2="120" y1={2 + (6 / 8) * 26} y2={2 + (6 / 8) * 26} className="goal" /></svg> : undefined,
      panel: curve ? <>
        <div className="pk-head"><h2>{t("batch.moisture")}</h2></div>
        <div className="pk-facts">
          <p><b>{n1(curve[0])}%</b><span>{t("batch.start")}</span></p>
          <p><b>{n1(curve[curve.length - 1])}%</b><span>{t("batch.minutes", { n: (curve.length - 1) * 5 })}</span></p>
          {b.dryKg && <p><b>{kg(b.paddyKg - b.dryKg)} {t("unit.kg")}</b><span>{t("batch.waterOff")}</span></p>}
        </div>
        <LineChart values={curve} target={14} band={dryAt > 0 ? [dryAt, curve.length - 1] : undefined} width={900} height={190}
          yTicks={[12, 14, 16, 18, 20]} xLabels={[t("batch.start"), t("batch.minutes", { n: (curve.length - 1) * 5 })]}
          label={t("batch.moistChart", { from: n1(curve[0]), to: n1(curve[curve.length - 1]), n: (curve.length - 1) * 5 })} />
      </> : <p className="ml-quiet">{t("batch.notDried")}</p>,
    },
    {
      key: "paddy", label: t("batch.paddyIn"),
      big: <>{kg(b.tins)}<i>{t("unit.tins")}</i></>,
      sub: t("batch.atMoisture", { kg: kg(b.paddyKg), m: b.moisture }),
      panel: <>
        <div className="pk-head"><h2>{t("batch.happened")}</h2></div>
        <div className="pk-facts">
          <p><b>{kg(b.paddyKg)} {t("unit.kg")}</b><span>{t("batch.paddyIn")}</span></p>
          <p><b>{b.dryKg ? `${kg(b.dryKg)} ${t("unit.kg")}` : "–"}</b><span>{t("batch.dry")}</span></p>
        </div>
        <ol className="ml-log">
          {b.history.map(([at, what, v]) => <li key={at + what}><time>{at}</time>{t(`batch.event.${what}`, { v: v ?? "" })}</li>)}
        </ol>
      </>,
    },
  ];

  return (
    <MillPage tab="production">
      <Link href="/production" className="ml-back"><ArrowLeft size={14} aria-hidden="true" /> {t("batch.all")}</Link>
      <header className="ml-top">
        <div>
          <h1>{b.no} <span className="ml-kind">{t("lot.mil")}</span><Hint text={t("previewTitle")} /></h1>
          <p>
            {own ? t("batch.boughtFrom", { variety: b.variety, name: b.supplier ?? "" }) : t("batch.milledFor", { variety: b.variety, name: customer })}{" "}
            {t("batch.crew", { line: t("lineName", { n: b.line.slice(-1) }), shift: t(`batch.shift.${b.shift}`), op: b.operator })}{" "}
            <OwnerPill b={b} />
          </p>
        </div>
        {b.stage === "REVIEW" && bal && (
          <div className="ml-decide pk-decide">
            <p>{t("batch.check")}</p>
            <button type="button" className="ml-btn ghost" disabled title={t("preview")}><RotateCcw size={16} aria-hidden="true" /> {t("batch.reweigh")}</button>
            <button type="button" className="ml-btn" disabled title={t("preview")}><Check size={16} aria-hidden="true" /> {t("batch.approve")}</button>
          </div>
        )}
      </header>

      <KpiBoard label={t("prod.kpis")} initial={b.out ? "recovery" : "paddy"} tiles={tiles} />

      <Card className="ml-trackcard pk-track"><BatchSteps steps={steps} /></Card>
    </MillPage>
  );
}

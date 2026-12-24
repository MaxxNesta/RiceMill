import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Plus, Check, AlertTriangle } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { sql, DISPLAY_TZ } from "@/lib/db";
import { batchOutput, millingHistory, packProgress, packText, packingHistory, toPack, RECOVERY_TARGET, BAG_KG, type PackLine } from "@/lib/mill-batches";
import { MillPage, YieldStrip, Gauge, Hint, PARTS, partOf, type Part } from "@/components/production-bits";
import { CancelBatchButton } from "@/components/stage-forms";
import { BatchSteps, type BatchStep } from "@/components/batch-steps";

const nf = (v: number) => Math.round(v).toLocaleString("en-US");
const TONE = { planned: "ready", milled: "posted", cancelled: "none" } as const;

/** One milling batch: where its paddy came from, what it made and posted, and the packing lots taken from it. */
export default async function BatchPage({ params }: { params: Promise<{ no: string }> }) {
  const { no } = await params;
  const user = await requireUser();
  const my = (await getLocale()) === "my";
  const [b] = await millingHistory(user.companyId, my, decodeURIComponent(no));
  if (!b) notFound();
  // Everything after the batch itself at once: its output, packing, loose rice and road (lot, dryer load).
  const [t, out, packs, looseLots, [src]] = await Promise.all([
    getTranslations("mill"), batchOutput(user.companyId, my, b), packingHistory(user.companyId, my, b.id),
    b.own && b.riceKg != null ? packProgress(sql, user.companyId, my, b.id) : Promise.resolve(new Map<string, { lines: PackLine[] }>()),
    sql`
    select l.lot_no, to_char(l.received_on, 'YYYY-MM-DD') as received, p.name as customer,
           d.batch_no as dry_no, d.dryer, d.kg::float as dry_in, d.dry_kg::float as dry_out,
           d.moisture_in::float as m_in, d.moisture_out::float as m_out,
           to_char(d.started_at at time zone ${DISPLAY_TZ}, 'YYYY-MM-DD HH24:MI') as dry_start,
           to_char(d.ended_at at time zone ${DISPLAY_TZ}, 'YYYY-MM-DD HH24:MI') as dry_end
      from milling_batch m left join customer_paddy_lot l on l.id = m.lot_id
      left join business_partner p on p.id = l.customer_id left join drying_batch d on d.id = m.drying_batch_id
     where m.id = ${b.id}`,
  ]);
  const paddy = b.dryKg ?? b.kg;
  const lines = looseLots.get(b.id)?.lines ?? [];
  // Still to bag: loose and not left loose. Rice left loose finishes packing as bagging it all does.
  const loose = lines.filter(toPack).reduce((s, l) => s + l.looseKg, 0);
  const source = b.own ? `${b.variety}, ${t("ownPaddy")}` : `${b.label}, ${b.variety}`;
  const made = out.reduce((s, l) => s + l.kg, 0);
  const milled = b.status === "milled", packedKg = packs.reduce((s, p) => s + p.kg, 0);
  const steps: BatchStep[] = [
    { key: "weigh", state: "done", station: "weigh",
      lot: src?.lot_no ? { kind: "cus", label: src.customer, no: src.lot_no } : null,
      fact: src?.lot_no ? t("stepx.fromLot", { kg: nf(b.kg), name: src.customer }) : t("stepx.fromStock", { kg: nf(b.kg), variety: b.variety }),
      events: src?.received ? [{ at: src.received, text: t("batch.event.received") }] : [],
      links: [src?.lot_no ? { label: t("tab.customers"), href: "/production/customers" } : { label: t("rec.intake"), href: "/production/intake/history" }] },
    { key: "drying", state: "done", station: "dryer",
      lot: src?.dry_no ? { kind: "dry", label: src.dryer, no: src.dry_no } : null,
      fact: src?.dry_no ? t("stepx.dried", { wet: nf(src.dry_in ?? b.kg), dry: nf(src.dry_out ?? 0), m: src.m_out ?? "" }) : t("stepx.noDry"),
      events: src?.dry_no ? [
        { at: src.dry_start, text: `${t("batch.event.dryStart")}, ${src.m_in}%` },
        ...(src.dry_end ? [{ at: src.dry_end, text: `${t("batch.event.dryEnd")}, ${src.m_out}%` }] : []),
      ] : [],
      links: [{ label: t("rec.drying"), href: "/production/drying/history" }] },
    { key: "milling", state: milled ? "done" : "now", station: "mill",
      lot: { kind: "mil", label: t("lineName", { n: b.line }), no: b.no },
      fact: b.status === "cancelled" ? t("next.cancelled")
        : milled && b.riceKg != null ? t("stepx.milled", { rice: nf(b.riceKg), pct: ((b.riceKg / paddy) * 100).toFixed(1) }) : t("next.planned", { line: t("lineName", { n: b.line }) }),
      events: [{ at: b.startsAt, text: t("batch.event.planned") }, ...(b.closedAt ? [{ at: b.closedAt, text: t("batch.event.output") }] : [])],
      links: b.docId ? [{ label: b.docNo ?? "", href: `/documents/${b.docId}` }]
        : b.status === "planned" ? [{ label: t("next.record"), href: `/production/output?batch=${encodeURIComponent(b.no)}` }] : [] },
    ...(b.own ? [{ key: "packing", state: !milled ? "next" : loose > 0 ? "now" : "done", station: "pack", lot: null,
      fact: milled ? (lines.length ? packText(t as unknown as (k: string, v: Record<string, string>) => string, lines) : t("stepx.packed", { packed: nf(packedKg), loose: nf(loose) })) : null,
      events: [...packs].reverse().map((p) => ({ at: p.date, text: p.part ? `${p.no}: ${nf(p.kg)} ${t("unit.kg")}, ${p.size}` : `${p.no}: ${t("batch.event.packed", { v: nf(p.bags) })}, ${p.size}` })),
      links: [{ label: t("next.packIt"), href: `/production/packing?batch=${encodeURIComponent(b.no)}` }, { label: t("rec.packing"), href: "/production/packing/history" }] } as BatchStep] : []),
    { key: "dispatch", station: "dispatch", lot: null, events: [],
      state: !milled ? "next" : b.own ? (loose > 0 ? "next" : "now") : "now",
      fact: milled ? (b.own ? t("stepx.toSell") : t("stepx.toHandBack", { name: src?.customer ?? "" })) : null,
      links: b.own ? [{ label: t("stepx.deliveries"), href: "/sales/deliver" }] : [{ label: t("next.handBackIt"), href: "/production/customers" }] },
  ];
  // Where the paddy went: each product to its part, and what nothing accounts for (dust, stones, spill).
  const parts = Object.fromEntries(PARTS.map((p) => [p, 0])) as Record<Part, number>;
  for (const l of out) { const p = partOf(l.product); if (p) parts[p] += l.kg; }
  parts.loss = Math.max(0, paddy - made);
  const recovery = milled && parts.head ? (parts.head / paddy) * 100 : null;
  const facts: [string, React.ReactNode][] = [
    [t("rec.source"), source],
    [t("rec.paddyKg"), <>{nf(b.kg)}{b.tins ? ` (${nf(b.tins)} ${t("unit.tins")})` : ""}</>],
    ...(b.dryNo ? [[t("rec.drying"), <>{b.dryNo}: {nf(b.dryKg ?? 0)} {t("unit.kg")}</>] as [string, React.ReactNode]] : []),
    [t("plan.line"), `${t("lineName", { n: b.line })}, ${t(`plan.${b.shift}`)}${b.operator ? `, ${b.operator}` : ""}`],
    [t("plan.start"), b.startsAt],
    ...(b.closedAt ? [[t("rec.milledAt"), b.closedAt] as [string, React.ReactNode]] : []),
    ...(b.riceKg != null ? [[t("out.yield"), `${((b.riceKg / paddy) * 100).toFixed(1)}% (${nf(b.riceKg)} / ${nf(paddy)} ${t("unit.kg")})`] as [string, React.ReactNode]] : []),
    ...(b.docId ? [[t("rec.doc"), <Link key="d" href={`/documents/${b.docId}`} className="fa-jlink">{b.docNo}</Link>] as [string, React.ReactNode]] : []),
  ];
  return (
    <MillPage>
      <Link href="/production/records" className="ml-back"><ArrowLeft size={14} aria-hidden="true" /> {t("rec.mill")}</Link>
      <header className="ml-top">
        <div><h1>{b.no} <span className={`fa-pill ${TONE[b.status]}`}>{t(`rec.st.${b.status}`)}</span></h1></div>
        <Link href="/production/new" className="ml-quiet-act"><Plus size={14} aria-hidden="true" /> {t("next.planNew")}</Link>
      </header>
      {/* What this status means and the one thing to do next. */}
      <section className="card card-body ml-next">
        <p>{b.status === "planned" ? t("next.planned", { line: t("lineName", { n: b.line }) })
          : b.status === "cancelled" ? t("next.cancelled")
          : !b.own ? t("next.handBack")
          : loose > 0 ? t("next.pack", { kg: nf(loose) }) : t("next.packed")}</p>
        <div className="ml-acts">
          {b.status === "planned" && <>
            <Link href={`/production/output?batch=${encodeURIComponent(b.no)}`} className="ml-btn">{t("next.record")}</Link>
            <CancelBatchButton id={b.id} />
          </>}
          {b.status === "milled" && b.own && loose > 0 && <Link href={`/production/packing?batch=${encodeURIComponent(b.no)}`} className="ml-btn">{t("next.packIt")}</Link>}
          {b.status === "milled" && !b.own && <Link href="/production/customers" className="ml-btn">{t("next.handBackIt")}</Link>}
        </div>
      </section>
      <div className="ml-stats">
        <section className="card ml-stat">
          <span>{t("batch.paddyIn")}</span>
          <b>{b.tins ? <>{nf(b.tins)}<i>{t("unit.tins")}</i></> : <>{nf(b.kg)}<i>{t("unit.kg")}</i></>}</b>
          <small>{b.tins ? `${nf(b.kg)} ${t("unit.kg")}` : b.variety}{src?.m_in != null ? `, ${t("rec.moisture").toLowerCase()} ${src.m_in}%` : ""}</small>
        </section>
        <section className="card ml-stat">
          <span>{t("batch.dry")}</span>
          <b>{b.dryKg != null ? <>{nf(b.dryKg)}<i>{t("unit.kg")}</i></> : "—"}</b>
          <small>{b.dryKg != null ? t("batch.driedOff", { kg: nf(b.kg - b.dryKg) }) : t("stepx.noDry")}</small>
        </section>
        <section className="card ml-stat">
          <span>{t("prod.recovery")} <Hint text={t("factory.targetPct", { n: RECOVERY_TARGET })} /></span>
          <b>{recovery != null ? <>{recovery.toFixed(1)}<i>%</i></> : "—"}</b>
          <small>{recovery != null ? t("batch.riceBags", { kg: nf(parts.head), bags: (parts.head / BAG_KG).toFixed(1) }) : t("batch.notMilled")}</small>
          <Gauge v={recovery} lo={55} hi={70} goal={RECOVERY_TARGET} label={t("prod.recovery")} />
        </section>
      </div>
      <section className="card card-body"><BatchSteps steps={steps} /></section>
      {milled && made > 0 && (
        <section className="card card-body ml-went">
          <h2>{t("batch.wentTitle", { kg: nf(paddy) })}</h2>
          <YieldStrip parts={parts} input={paddy} big />
          <p className={`ml-balance ${made <= paddy ? "ok" : "bad"}`}>
            {made <= paddy ? <><Check size={16} aria-hidden="true" /> {t("batch.balanced")}</>
              : <><AlertTriangle size={16} aria-hidden="true" /> {t("batch.unexplained", { kg: nf(made - paddy) })}</>}
          </p>
        </section>
      )}
      <div className="ml-detail">
        <section className="card card-body">
          <dl className="ml-kv">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        </section>
        <section className="card">
          <div className="card-head"><h2>{t("rec.output")}</h2></div>
          {out.length === 0 ? <p className="card-body ml-quiet">{t("rec.notMilled")}</p> : (
            <table>
              <thead><tr><th>{t("rec.product")}</th><th className="r">{t("rec.kg")}</th>
                {b.own && <><th className="r">{t("rec.costKg")}</th><th className="r">{t("rec.value")}</th></>}</tr></thead>
              <tbody>
                {out.map((l) => (
                  <tr key={l.key}>
                    <td>{l.name ?? t(`pname.${l.product}`)}</td><td className="r">{nf(l.kg)}</td>
                    {b.own && <><td className="r">{nf(l.unitCost ?? 0)}</td><td className="r">{nf(l.value ?? 0)}</td></>}
                  </tr>
                ))}
                <tr><td><b>{t("rec.total")}</b></td><td className="r"><b>{nf(made)}</b></td>
                  {b.own && <><td /><td className="r"><b>{nf(out.reduce((s, l) => s + (l.value ?? 0), 0))}</b></td></>}</tr>
              </tbody>
            </table>
          )}
        </section>
        {b.own && (
          <section className="card">
            <div className="card-head"><h2>{t("rec.packing")}</h2></div>
            {packs.length === 0 ? <p className="card-body ml-quiet">{t("rec.packingEmpty")}</p> : (
              <table>
                <thead><tr><th>{t("rec.no")}</th><th>{t("rec.date")}</th><th>{t("rec.product")}</th><th>{t("pk.size")}</th>
                  <th className="r">{t("pk.bags")}</th><th className="r">{t("rec.kg")}</th><th>{t("rec.doc")}</th></tr></thead>
                <tbody>
                  {packs.map((p) => (
                    <tr key={p.id}><td><Link href={`/production/packing/history?q=${p.no}`} className="fa-jlink">{p.no}</Link></td><td>{p.date}</td><td>{p.product}</td><td>{p.size}</td>
                      <td className="r">{nf(p.bags)}</td><td className="r">{nf(p.kg)}</td>
                      <td>{p.docId ? <Link href={`/documents/${p.docId}`} className="fa-jlink">{p.docNo}</Link> : <span className="ml-sub">{t("rx.recordOnly")} <Hint text={t("rx.recordOnlyHint")} /></span>}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        )}
      </div>
    </MillPage>
  );
}

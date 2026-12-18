import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { millingHistory, packingHistory, looseRice, freeSources, dryingOnFloor, lastDays, RECOVERY_TARGET } from "@/lib/mill-batches";
import { customerPaddy } from "@/lib/paddy";
import { namedDays } from "@/lib/factory";
import { MillRecords, Gauge, Hint } from "@/components/production-bits";
import { DataTable, type DataRow } from "@/components/data-table";
import { KpiBoard } from "@/components/kpi-board";
import { LineChart } from "@/components/mill-chart";
import { DayBars } from "@/components/day-bars";

const nf = (v: number) => Math.round(v).toLocaleString("en-US");
const DAYS = 14;
const q = (path: string, no: string) => `${path}?q=${encodeURIComponent(no)}`;
/** A sentence with a link where its number goes, wherever the language puts it ("\u0000" marks the place). */
const around = (text: string, link: React.ReactNode) => { const [a, b = ""] = text.split("\u0000"); return <>{a}{link}{b}</>; };

/** Where a lot of paddy is on its road, step by step; each step reached opens its own record. */
const OPEN = ["waiting", "inDryer", "toPlan", "toMill", "toPack", "toHandBack"] as const;
type StageKey = (typeof OPEN)[number] | "done" | "cancelled";
type Seg = { step: string; state: "done" | "skip" | "now" | ""; href?: string; ref?: string };
type Row = {
  key: string; no: string; href: string; date: string; own: boolean; who: string; source: React.ReactNode; sourceText: string;
  stage: StageKey; segs: Seg[]; paddyKg: number; tins: number | null; line: string | null;
  pill: { tone: string; text: string }; riceKg: number | null; yieldPct: number | null; packedKg: number;
  doc: { id: string; no: string } | null;
};

/** Every lot on its way through the mill, from paddy in store to rice packed or handed back, with the figures it adds up to. */
export default async function Batches({ searchParams }: { searchParams: Promise<{ q?: string; stage?: string }> }) {
  const { q: query, stage: onlyStage } = await searchParams;
  const user = await requireUser();
  const co = user.companyId;
  const locale = await getLocale(), my = locale === "my";
  const [t, batches, packs, loose, customers, free, floor] = await Promise.all([
    getTranslations("mill"), millingHistory(co, my), packingHistory(co, my), looseRice(sql, co, my), customerPaddy(co, my),
    freeSources(sql, co, my), dryingOnFloor(co, my),
  ]);
  const looseOf = new Map(loose.map((b) => [b.batchId, b.items.reduce((s, i) => s + i.looseKg, 0)]));
  // shortcut: hand-backs are recorded per customer, not per batch, so a customer's batch is finished once the customer is owed nothing; split per lot if hand-backs ever name the batch.
  const owedTo = new Map(customers.map((c) => [c.name, c.riceDueKg]));
  const customerOf = (label: string) => label.slice(0, label.lastIndexOf(", "));
  const steps = (own: boolean) => own ? ["weigh", "drying", "milling", "packing", "dispatch"] : ["weigh", "drying", "milling", "handBack"];
  /** Segments up to `at` are done (drying skipped when the paddy went straight to the mill), `at` is now. */
  const road = (own: boolean, at: number, href: Record<string, string | undefined>, ref: Record<string, string | undefined>, skipDry = false): Seg[] =>
    steps(own).map((step, i) => ({
      step, ref: ref[step],
      state: i < at ? (step === "drying" && skipDry ? "skip" : "done") : i === at ? "now" : "",
      href: i <= at && !(step === "drying" && skipDry && i < at) ? href[step] : undefined,
    }));
  const intakeOf = (own: boolean, variety: string, lotNo: string | null) => q("/production/intake/history", own ? variety : lotNo ?? "");
  const lotLink = (customer: string, lotNo: string | null, variety: string) =>
    <>{customer}, <Link href={q("/production/intake/history", lotNo ?? "")} className="fa-jlink">{lotNo}</Link>, {variety}</>;

  const rows: Row[] = [
    // Weighed in and free: the mill's own by variety (its paddy is pooled), each customer lot's tins not yet set aside.
    ...free.filter((s) => (s.own ? s.freeKg : s.freeTins) > 0).map((s): Row => {
      const kg = s.own ? s.freeKg : s.freeTins * s.kgPerTin;
      const weigh = s.own ? q("/production/intake/history", s.variety) : q("/production/intake/history", s.lotNo);
      return {
        key: s.own ? `own:${s.itemId}` : `lot:${s.lotId}`, no: s.own ? s.variety : s.lotNo, href: weigh, date: "", own: s.own, who: s.own ? t("ownPaddy") : s.customer,
        source: s.own ? t("ownPaddy") : `${s.customer}, ${s.variety}`, sourceText: s.own ? t("ownPaddy") : `${s.customer} ${s.variety}`,
        stage: "waiting", segs: road(s.own, 1, { weigh, drying: "/production/drying" }, { weigh: s.own ? s.variety : s.lotNo }),
        paddyKg: kg, tins: s.own ? null : s.freeTins, line: null, pill: { tone: "due", text: t("fx.inStore") },
        riceKg: null, yieldPct: null, packedKg: 0, doc: null,
      };
    }),
    // In a dryer, or dried and not yet planned for milling.
    ...floor.map((d): Row => {
      const at = d.dryKg ? 2 : 1, weigh = intakeOf(d.own, d.variety, d.lotNo), dry = q("/production/drying/history", d.no);
      return {
        key: d.id, no: d.no, href: dry, date: d.startedAt, own: d.own, who: d.own ? t("ownPaddy") : customerOf(d.label),
        source: d.own ? `${d.variety}, ${t("ownPaddy")}` : lotLink(customerOf(d.label), d.lotNo, d.variety), sourceText: `${d.label} ${d.variety}`,
        stage: d.dryKg ? "toPlan" : "inDryer",
        segs: road(d.own, at, { weigh, drying: dry, milling: "/production/new" }, { weigh: d.own ? d.variety : d.lotNo ?? "", drying: d.no }),
        paddyKg: d.dryKg ?? d.kg, tins: d.tins, line: null, pill: { tone: d.dryKg ? "ready" : "due", text: t(`rec.st.${d.dryKg ? "dried" : "drying"}`) },
        riceKg: null, yieldPct: null, packedKg: 0, doc: null,
      };
    }),
    // Milling batches: planned, milled and on to packing or the customer, finished, or cancelled.
    ...batches.map((b): Row => {
      const paddy = b.dryKg ?? b.kg, page = `/production/${b.no}`;
      const stage: StageKey = b.status === "cancelled" ? "cancelled" : b.status === "planned" ? "toMill"
        : b.own ? ((looseOf.get(b.id) ?? 0) > 0 ? "toPack" : "done")
        : (owedTo.get(customerOf(b.label)) ?? 0) > 0 ? "toHandBack" : "done";
      const at = { cancelled: -1, toMill: 2, toPack: 3, toHandBack: 3, done: steps(b.own).length }[stage as "toMill"];
      return {
        key: b.id, no: b.no, href: page, date: b.startsAt, own: b.own, who: b.own ? t("ownPaddy") : customerOf(b.label),
        source: b.own ? <>{b.variety}, {t("ownPaddy")}</> : lotLink(customerOf(b.label), b.lotNo, b.variety),
        sourceText: `${b.label} ${b.variety} ${b.dryNo ?? ""} ${b.operator}`,
        stage, segs: road(b.own, at, {
          weigh: intakeOf(b.own, b.variety, b.lotNo), drying: b.dryNo ? q("/production/drying/history", b.dryNo) : undefined, milling: page,
          packing: b.packedKg ? q("/production/packing/history", b.no) : `/production/packing?batch=${encodeURIComponent(b.no)}`,
          dispatch: "/sales/deliver", handBack: "/production/customers",
        }, { weigh: b.own ? b.variety : b.lotNo ?? "", drying: b.dryNo ?? undefined, milling: b.no }, !b.dryNo),
        paddyKg: paddy, tins: b.tins, line: `${t("lineName", { n: b.line })}, ${t(`plan.${b.shift}`)}`,
        pill: { tone: { planned: "ready", milled: "posted", cancelled: "none" }[b.status], text: t(`rec.st.${b.status}`) },
        riceKg: b.riceKg, yieldPct: b.riceKg && paddy ? (b.riceKg / paddy) * 100 : null, packedKg: b.packedKg,
        doc: b.docId ? { id: b.docId, no: b.docNo ?? "" } : null,
      };
    }),
  ];
  const dryNoOf = new Map(batches.map((b) => [b.id, b.dryNo]));

  // ---- the figures
  const days = lastDays(30).slice(-DAYS), today = days[DAYS - 1], from30 = lastDays(30)[0];
  const dateLocale = my ? "my-MM" : "en-GB";

  const open = rows.filter((r) => (OPEN as readonly string[]).includes(r.stage));
  const LANES = [
    { key: "waiting", of: ["waiting"], href: "/production/drying" },
    { key: "drying", of: ["inDryer", "toPlan"], href: "/production/drying/history" },
    { key: "toMill", of: ["toMill"], href: "/production/output" },
    { key: "toPack", of: ["toPack"], href: "/production/packing" },
    { key: "toHandBack", of: ["toHandBack"], href: "/production/customers" },
  ];
  const lanes = LANES.map((l) => {
    const list = open.filter((r) => l.of.includes(r.stage));
    const kg = list.reduce((s, r) => s + (r.stage === "toPack" ? looseOf.get(r.key) ?? 0 : r.stage === "toHandBack" ? r.riceKg ?? 0 : r.paddyKg), 0);
    return { ...l, n: list.length, kg };
  });
  const maxLane = Math.max(1, ...lanes.map((l) => l.kg));

  const milled = batches.filter((b) => b.status === "milled" && b.riceKg && b.closedAt && b.closedAt.slice(0, 10) >= from30)
    .sort((a, b) => a.closedAt!.localeCompare(b.closedAt!));
  const rec = milled.map((b) => Math.round((b.riceKg! / (b.dryKg ?? b.kg)) * 1000) / 10);
  const recAvg = rec.length ? rec.reduce((s, v) => s + v, 0) / rec.length : null;
  const recLo = Math.floor(Math.min(RECOVERY_TARGET, ...rec) - 2), recHi = Math.ceil(Math.max(RECOVERY_TARGET, ...rec) + 2);
  const recTicks = [recLo, Math.round((recLo + recHi) / 2), recHi];

  const riceOn = (d: string) => batches.filter((b) => b.status === "milled" && b.closedAt?.startsWith(d)).reduce((s, b) => s + (b.riceKg ?? 0), 0);
  // DayBars reads each day's figure from `bags`, whatever it counts.
  const riceDays = days.map((date) => ({ date, bags: riceOn(date) }));
  const bagDays = days.map((date) => ({ date, bags: packs.filter((p) => p.date === date).reduce((s, p) => s + p.bags, 0) }));
  const cols = (d: { date: string; bags: number }[]) => {
    const top = Math.max(1, ...d.map((x) => x.bags));
    return <span className="pk-cols">{d.map((x) => <i key={x.date} style={{ height: `${(x.bags / top) * 100}%` }} />)}</span>;
  };

  const tiles = [
    { key: "open", label: t("bk.open"), big: <>{open.length}<i>{t("bk.items")}</i></>,
      sub: open.length ? lanes.filter((l) => l.n).map((l) => `${l.n} ${t(`stg.${l.key}`).toLowerCase()}`).join(", ") : t("bk.allDone"),
      mini: <span className="pk-split stg">{lanes.map((l) => <i key={l.key} className={l.key} style={{ flexGrow: l.n }} />)}</span>,
      panel: <>
        <div className="pk-head"><h2>{t("bk.open")} <Hint text={t("bk.openNote")} /></h2></div>
        <ul className="pk-lots">
          {lanes.map((l) => (
            <li key={l.key}>
              <Link href={l.href}>
                <b>{t(`stg.${l.key}`)}</b>
                <span className="pk-lot-who">{t(l.key === "waiting" ? "bk.nLots" : l.key === "drying" ? "bk.nLoads" : "bk.nBatches", { n: l.n })}</span>
                <span className="pk-lot-bar"><i className="own" style={{ width: `${(l.kg / maxLane) * 100}%` }} /></span>
                <span className="pk-lot-n">{nf(l.kg)} <small>{t("unit.kg")}</small></span>
              </Link>
            </li>
          ))}
        </ul>
      </> },
    { key: "recovery", label: t("prod.recovery"), big: recAvg == null ? "—" : <>{recAvg.toFixed(1)}<i>%</i></>,
      sub: recAvg == null ? t("bk.noneMilled") : t("bk.recoverySub", { n: rec.length, target: RECOVERY_TARGET }),
      mini: <Gauge v={recAvg} lo={55} hi={70} goal={RECOVERY_TARGET} label={t("bk.recoverySub", { n: rec.length, target: RECOVERY_TARGET })} />,
      panel: <>
        <div className="pk-head"><h2>{t("prod.recovery")}</h2></div>
        {recAvg != null && <div className="pk-facts">
          <p><b>{recAvg.toFixed(1)}%</b><span>{t("bk.avg30", { n: rec.length })}</span></p>
          <p><b>{RECOVERY_TARGET}%</b><span>{t("prod.target")}</span></p>
          <p className={Math.min(...rec) < RECOVERY_TARGET - 2 ? "warn" : ""}><b>{Math.min(...rec).toFixed(1)}%</b>
            <span>{around(t("bk.lowest", { no: "\u0000" }), <Link href={`/production/${milled[rec.indexOf(Math.min(...rec))].no}`} className="fa-jlink">{milled[rec.indexOf(Math.min(...rec))].no}</Link>)}</span></p>
        </div>}
        {rec.length > 1
          ? <LineChart values={rec} target={RECOVERY_TARGET} warnBelow={RECOVERY_TARGET - 2} width={900} height={190} yTicks={recTicks}
              xLabels={[milled[0].closedAt!.slice(5, 10), milled[milled.length - 1].closedAt!.slice(5, 10)]}
              label={t("bk.recoveryChart", { now: recAvg!.toFixed(1), target: RECOVERY_TARGET })} />
          : <p className="ml-quiet">{t("bk.fewBatches")}</p>}
      </> },
    { key: "rice", label: t("bk.rice"), big: <>{nf(riceDays.reduce((s, d) => s + d.bags, 0))}<i>{t("unit.kg")}</i></>,
      sub: t("bk.riceToday", { kg: nf(riceOn(today)) }), mini: cols(riceDays),
      panel: <div className="pk-bags"><DayBars days={namedDays(riceDays, dateLocale)} title={t("bk.rice")} kind="kg" /></div> },
    { key: "bags", label: t("bk.bags"), big: <>{nf(bagDays[DAYS - 1].bags)}<i>{t("unit.bags")}</i></>,
      sub: t("bk.bags14", { n: nf(bagDays.reduce((s, d) => s + d.bags, 0)) }), mini: cols(bagDays),
      panel: <div className="pk-bags"><DayBars days={namedDays(bagDays, dateLocale)} title={t("prod.bagged")} /></div> },
  ];

  // The board: one column a step, a card for each lot or batch at it, oldest work first.
  const BOARD = [
    { key: "intake", of: ["waiting"] }, { key: "drying", of: ["inDryer", "toPlan"] }, { key: "milling", of: ["toMill"] },
    { key: "packing", of: ["toPack"] }, { key: "dispatch", of: ["toHandBack"] },
  ];
  const SHOW = 4;
  const board = (
    <section className="ml-flow" aria-label={t("prod.floor")}>
      {BOARD.map((c) => {
        const list = rows.filter((r) => c.of.includes(r.stage));
        return (
          <div key={c.key} className="ml-lane">
            <h2>{t(`column.${c.key}`)}<span className="ml-count">{list.length}</span></h2>
            {list.slice(0, SHOW).map((r) => (
              <Link key={r.key} href={r.href} className="ml-token">
                <span className="ml-token-head"><span className="ml-token-no">{r.no}</span>
                  {r.yieldPct != null && <span className="ml-token-rec">{r.yieldPct.toFixed(0)}%</span>}</span>
                <span className="ml-token-big">{r.riceKg != null ? <>{nf(r.riceKg)}<i>{t("unit.kg")}</i></> : r.tins ? <>{nf(r.tins)}<i>{t("unit.tins")}</i></> : <>{nf(r.paddyKg)}<i>{t("unit.kg")}</i></>}</span>
                <span className="ml-token-what">{r.who}</span>
                {r.riceKg != null && <span className="ml-strip-bar" aria-hidden="true">
                  <span className="ml-seg head" style={{ flexGrow: r.riceKg }} /><span className="ml-seg loss" style={{ flexGrow: Math.max(0, r.paddyKg - r.riceKg) }} /></span>}
                <span className="ml-token-fig">{t(`stg.${r.stage}`)}</span>
              </Link>
            ))}
            {list.length > SHOW && <Link href={`/production?stage=${c.of[0]}`} className="ml-more">{t("bk.more", { n: list.length - SHOW })}</Link>}
            {list.length === 0 && <p className="ml-quiet">{t("prod.nothing")}</p>}
          </div>
        );
      })}
    </section>
  );
  const stepName = (k: string) => t(k === "handBack" ? "stg.toHandBack" : `track.${k}`);
  const data: DataRow[] = rows.map((r) => {
    const stageText = t(`stg.${r.stage}`);
    const dryNo = dryNoOf.get(r.key);
    return {
      key: r.key,
      searchText: `${r.no} ${r.sourceText} ${r.doc?.no ?? ""} ${stageText}`.toLowerCase(),
      facet: { progress: r.stage === "done" ? "done" : r.stage === "cancelled" ? "cancelled" : "open", stage: r.stage, whose: r.own ? "own" : "cus" },
      sort: { no: r.no, date: r.date, paddy: r.paddyKg, rice: r.riceKg ?? -1, stage: OPEN.indexOf(r.stage as (typeof OPEN)[number]) },
      csv: { no: r.no, date: r.date, source: r.sourceText, stage: stageText, paddy: Math.round(r.paddyKg), line: r.line ?? "", status: r.pill.text,
             rice: r.riceKg ?? "", yield: r.yieldPct?.toFixed(1) ?? "", packed: r.packedKg || "", doc: r.doc?.no ?? "" },
      node: (
        <tr key={r.key}>
          <td className="nowrap"><Link href={r.href} className="fa-jlink">{r.no}</Link></td>
          <td className="nowrap">{r.date || "—"}</td>
          <td>{r.source}{dryNo && <span className="ml-sub"> {around(t("out.driedIn", { no: "\u0000" }), <Link href={q("/production/drying/history", dryNo)} className="fa-jlink">{dryNo}</Link>)}</span>}</td>
          <td className="nowrap">
            <span className={`ml-stg ${r.stage}`}>
              <span className="ml-stg-bar">
                {r.segs.map((s) => {
                  const label = `${stepName(s.step)}${s.ref ? `: ${s.ref}` : ""}`;
                  return s.href
                    ? <Link key={s.step} href={s.href} title={label} aria-label={label}><i className={s.state} /></Link>
                    : <span key={s.step} title={stepName(s.step)}><i className={s.state} /></span>;
                })}
              </span>
              {stageText}
            </span>
          </td>
          <td className="r">{nf(r.paddyKg)}{r.tins ? <span className="ml-sub"> ({nf(r.tins)} {t("unit.tins")})</span> : null}</td>
          <td className="nowrap">{r.line ?? "—"}</td>
          <td><span className={`fa-pill ${r.pill.tone}`}>{r.pill.text}</span></td>
          <td className="r">{r.riceKg != null ? nf(r.riceKg) : "—"}</td>
          <td className="r">{r.yieldPct != null ? `${r.yieldPct.toFixed(1)}%` : "—"}</td>
          <td className="r">{r.packedKg ? <Link href={q("/production/packing/history", r.no)} className="fa-jlink">{nf(r.packedKg)}</Link> : "—"}</td>
          <td className="nowrap">{r.doc ? <Link href={`/documents/${r.doc.id}`} className="fa-jlink">{r.doc.no}</Link> : "—"}</td>
        </tr>
      ),
    };
  });
  return (
    <MillRecords title={t("bk.title")} lead={t("bk.lead")} actions={<>
      <Link href="/production/output" className="ml-btn ghost">{t("out.title")}</Link>
      <Link href="/production/packing" className="ml-btn ghost">{t("pk.title")}</Link>
      <Link href="/production/new" className="ml-btn">{t("plan.title")}</Link>
    </>} above={rows.length > 0 && <><KpiBoard label={t("prod.kpis")} initial="open" tiles={tiles} />{board}</>}>
      {rows.length === 0 ? (
        <div className="fa-empty"><strong>{t("rec.none")}</strong><span>{t("rec.millEmpty")}</span></div>
      ) : (
        <DataTable rows={data} storageKey="mill-batches" csvFilename="mill-batches.csv" searchPlaceholder={t("rec.search")} defaultHidden={["line", "yield"]}
          defaultSort={{ key: "stage", dir: "asc" }} initialFilters={onlyStage ? { stage: onlyStage } : query ? {} : { progress: "open" }} initialQuery={query}
          filters={[
            { key: "progress", allLabel: t("stg.all"), label: t("stg.progress"),
              options: [{ value: "open", label: t("stg.open") }, { value: "done", label: t("stg.done") }, { value: "cancelled", label: t("stg.cancelled") }] },
            { key: "stage", allLabel: t("stg.allSteps"), label: t("stg.stage"),
              options: [...OPEN, "done", "cancelled"].map((s) => ({ value: s, label: t(`stg.${s}`) })) },
            { key: "whose", allLabel: t("rec.allWhose"), label: t("rec.whose"),
              options: [{ value: "own", label: t("ownPaddy") }, { value: "cus", label: t("rec.cusPaddy") }] },
          ]}
          columns={[
            { key: "no", label: t("rec.no"), sortable: true }, { key: "date", label: t("rec.date"), sortable: true },
            { key: "source", label: t("rec.source") }, { key: "stage", label: t("stg.stage"), sortable: true },
            { key: "paddy", label: t("rec.paddyKg"), sortable: true, align: "r" },
            { key: "line", label: t("plan.line") }, { key: "status", label: t("rec.status") },
            { key: "rice", label: t("rec.riceKg"), sortable: true, align: "r" }, { key: "yield", label: t("out.yield"), align: "r" },
            { key: "packed", label: t("rec.packedKg"), align: "r" }, { key: "doc", label: t("rec.doc") },
          ]} />
      )}
    </MillRecords>
  );
}

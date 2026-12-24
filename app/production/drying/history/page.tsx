import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { dryingHistory, dateSort, lastDays } from "@/lib/mill-batches";
import { MillRecords, Gauge, Hint, whoseFilter, varietyFilter } from "@/components/production-bits";
import { DataTable, type DataRow } from "@/components/data-table";
import { KpiBoard } from "@/components/kpi-board";

const nf = (v: number) => Math.round(v).toLocaleString("en-US");
const q = (path: string, no: string) => `${path}?q=${encodeURIComponent(no)}`;
const TONE = { drying: "due", dried: "ready", milling: "ready", milled: "posted", cancelled: "none" } as const;
/** Paddy is milled at this moisture; a load dried to more than this is off. */
const DRY_TO = 14;

/** Dryer loads (DRY-): where the paddy came from, moisture in and out, the weight lost, and the milling batch each went into. */
export default async function DryingHistory({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q: query } = await searchParams;
  const user = await requireUser();
  const my = (await getLocale()) === "my";
  const [t, rows] = await Promise.all([getTranslations("mill"), dryingHistory(user.companyId, my)]);

  const from30 = lastDays(30)[0];
  const inDryer = rows.filter((d) => d.status === "drying"), dried = rows.filter((d) => d.status === "dried");
  const done = rows.filter((d) => d.dryKg && d.moistureOut != null && d.status !== "cancelled" && (d.endedAt ?? "").slice(0, 10) >= from30);
  const mOut = done.length ? done.reduce((s, d) => s + d.moistureOut!, 0) / done.length : null;
  const lost = done.length ? done.reduce((s, d) => s + ((d.kg - d.dryKg!) / d.kg) * 100, 0) / done.length : null;
  const hours = (d: (typeof rows)[number]) => (Date.now() - Date.parse(`${d.startedAt.replace(" ", "T")}:00+06:30`)) / 36e5;
  const floorList = [...inDryer, ...dried];

  const tiles = [
    { key: "floor", label: t("rx.floor"), big: <>{floorList.length}<i>{t("rx.loads")}</i></>,
      sub: t("rx.floorSub", { dry: inDryer.length, done: dried.length }),
      panel: <>
        <div className="pk-head"><h2>{t("rx.floor")}</h2><Link href="/production/drying" className="fa-jlink">{t("rx.toFloor")}</Link></div>
        {floorList.length === 0 ? <p className="ml-quiet">{t("dr.none")}</p> : (
          <ul className="pk-lots">
            {floorList.map((d) => (
              <li key={d.id}>
                <Link href={d.status === "drying" ? "/production/drying" : "/production/new"}>
                  <b>{d.no}</b><span className="pk-lot-who">{d.dryer}, {d.own ? d.variety : d.label}</span><span />
                  <span className="pk-lot-n">{d.status === "drying" ? t("rx.hoursIn", { h: hours(d).toFixed(1) }) : t("rx.toPlan", { kg: nf(d.dryKg ?? 0) })}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </> },
    { key: "moisture", label: t("rx.mOut"), big: mOut == null ? "—" : <>{mOut.toFixed(1)}<i>%</i></>,
      sub: mOut == null ? t("rx.noLoads") : t("rx.mOutSub", { n: done.length, aim: DRY_TO }),
      mini: <Gauge v={mOut} lo={10} hi={20} goal={DRY_TO} good="below" label={t("rx.mOutSub", { n: done.length, aim: DRY_TO })} />,
      panel: <>
        <div className="pk-head"><h2>{t("rx.mOut")}</h2></div>
        <ul className="pk-lots">
          {done.slice().sort((a, b) => (b.endedAt ?? "").localeCompare(a.endedAt ?? "")).slice(0, 8).map((d) => (
            <li key={d.id}>
              <Link href={q("/production/drying/history", d.no)}>
                <b>{d.no}</b><span className="pk-lot-who">{d.moistureIn}% → {d.moistureOut}%</span>
                <span className="pk-lot-bar"><i className="own" style={{ width: `${Math.min(100, ((20 - d.moistureOut!) / 10) * 100)}%` }} /></span>
                <span className={`pk-lot-n${d.moistureOut! > DRY_TO ? " warn" : ""}`}>{d.moistureOut}%</span>
              </Link>
            </li>
          ))}
        </ul>
      </> },
    { key: "lost", label: t("rec.shrink"), big: lost == null ? "—" : <>{lost.toFixed(1)}<i>%</i></>,
      sub: lost == null ? t("rx.noLoads") : t("rx.lostSub", { n: done.length, kg: nf(done.reduce((s, d) => s + d.kg - d.dryKg!, 0)) }),
      panel: <><div className="pk-head"><h2>{t("rec.shrink")} <Hint text={t("rx.lostNote")} /></h2></div>
        <div className="pk-facts">
          <p><b>{lost == null ? "—" : `${lost.toFixed(1)}%`}</b><span>{t("rx.lostAvg")}</span></p>
          <p><b>{nf(done.reduce((s, d) => s + d.kg - d.dryKg!, 0))} {t("unit.kg")}</b><span>{t("rx.water")}</span></p>
          <p><b>{nf(done.reduce((s, d) => s + (d.fuelKg ?? 0), 0))} {t("unit.kg")}</b><span>{t("rec.fuel")}</span></p>
        </div></> },
  ];

  const data: DataRow[] = rows.map((d) => {
    const source = d.own ? `${d.variety}, ${t("ownPaddy")}` : `${d.label}, ${d.variety}`;
    const shrink = d.dryKg ? ((d.kg - d.dryKg) / d.kg) * 100 : null;
    // The load itself opens where it is handled now: the dryer floor, the plan form, or its milling batch.
    const here = d.millNo ? `/production/${d.millNo}` : d.status === "dried" ? "/production/new" : d.status === "drying" ? "/production/drying" : null;
    return {
      key: d.id,
      searchText: `${d.no} ${source} ${d.dryer} ${d.millNo ?? ""}`.toLowerCase(),
      facet: { status: d.status, dryer: d.dryer, whose: d.customerId ?? "own", variety: d.variety },
      sort: { no: d.no, start: dateSort(d.startedAt), kg: d.kg },
      csv: { no: d.no, start: d.startedAt, end: d.endedAt ?? "", source, dryer: d.dryer, kg: d.kg,
             moisture: `${d.moistureIn}${d.moistureOut != null ? ` > ${d.moistureOut}` : ""}`, dry: d.dryKg ?? "",
             shrink: shrink?.toFixed(1) ?? "", fuel: d.fuelKg ?? "", status: t(`rec.st.${d.status}`), mill: d.millNo ?? "" },
      node: (
        <tr key={d.id}>
          <td className="nowrap">{here ? <Link href={here} className="fa-jlink">{d.no}</Link> : d.no}</td>
          <td className="nowrap">{d.startedAt}</td>
          <td className="nowrap">{d.endedAt ?? "—"}</td>
          <td>{d.own ? <Link href={q("/production/intake/history", d.variety)} className="fa-jlink">{d.variety}</Link>
            : <>{d.label.slice(0, d.label.lastIndexOf(", "))}, <Link href={q("/production/intake/history", d.lotNo ?? "")} className="fa-jlink">{d.lotNo}</Link></>}
            <span className="ml-sub"> {d.own ? t("ownPaddy") : d.variety}</span></td>
          <td className="nowrap">{d.dryer}</td>
          <td className="r">{nf(d.kg)}</td>
          <td className={`r nowrap${d.moistureOut != null && d.moistureOut > DRY_TO ? " ml-warn" : ""}`}>{d.moistureIn}%{d.moistureOut != null && ` → ${d.moistureOut}%`}</td>
          <td className="r">{d.dryKg ? nf(d.dryKg) : "—"}</td>
          <td className="r">{shrink != null ? `${shrink.toFixed(1)}%` : "—"}</td>
          <td className="r">{d.fuelKg ? nf(d.fuelKg) : "—"}</td>
          <td><span className={`fa-pill ${TONE[d.status]}`}>{t(`rec.st.${d.status}`)}</span></td>
          <td className="nowrap">{d.millNo ? <Link href={`/production/${d.millNo}`} className="fa-jlink">{d.millNo}</Link>
            : d.status === "dried" ? <Link href="/production/new" className="ml-sub">{t("plan.title")}</Link> : "—"}</td>
        </tr>
      ),
    };
  });
  return (
    <MillRecords title={t("rec.drying")} lead={t("rec.dryingLead")} actions={
      <Link href="/production/drying" className="ml-btn">{t("dr.startSubmit")}</Link>
    } above={rows.length > 0 && <KpiBoard label={t("rx.figures")} initial="floor" tiles={tiles} />}>
      {rows.length === 0 ? (
        <div className="fa-empty"><strong>{t("rec.none")}</strong><span>{t("rec.dryingEmpty")}</span></div>
      ) : (
        <DataTable rows={data} storageKey="mill-drying" dateKey="start" csvFilename="drying.csv" searchPlaceholder={t("rec.search")}
          defaultSort={{ key: "start", dir: "desc" }} initialQuery={query}
          filters={[
            whoseFilter(t, rows.map((d) => ({ customerId: d.customerId, customer: d.label.slice(0, d.label.lastIndexOf(", ")) }))), varietyFilter(t, rows),
            { key: "status", allLabel: t("rec.allStatus"), label: t("rec.status"),
              options: (["drying", "dried", "milling", "milled", "cancelled"] as const).map((s) => ({ value: s, label: t(`rec.st.${s}`) })) },
            { key: "dryer", allLabel: t("rec.allDryers"), label: t("dr.unit"),
              options: [...new Set(rows.map((d) => d.dryer))].map((d) => ({ value: d, label: d })) },
          ]}
          columns={[
            { key: "no", label: t("rec.no"), sortable: true }, { key: "start", label: t("dr.start"), sortable: true },
            { key: "end", label: t("dr.end") }, { key: "source", label: t("rec.source") }, { key: "dryer", label: t("dr.unit") },
            { key: "kg", label: t("rec.paddyKg"), sortable: true, align: "r" }, { key: "moisture", label: t("rec.moisture"), align: "r" },
            { key: "dry", label: t("dr.finalKg"), align: "r" }, { key: "shrink", label: t("rec.shrink"), align: "r" },
            { key: "fuel", label: t("rec.fuel"), align: "r" }, { key: "status", label: t("rec.status") }, { key: "mill", label: t("rec.millBatch") },
          ]} />
      )}
    </MillRecords>
  );
}

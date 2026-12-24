import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { packingHistory, looseRice, dateSort, lastDays } from "@/lib/mill-batches";
import { namedDays } from "@/lib/factory";
import { MillRecords, Gauge, Hint, varietyFilter } from "@/components/production-bits";
import { DataTable, type DataRow } from "@/components/data-table";
import { KpiBoard } from "@/components/kpi-board";
import { DayBars } from "@/components/day-bars";

const nf = (v: number) => Math.round(v).toLocaleString("en-US");

/** Packing lots (FG-): rice from a milled batch in bags, with the stock adjustment each posted, or a record only. */
export default async function PackingHistory({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q: query } = await searchParams;
  const user = await requireUser();
  const my = (await getLocale()) === "my";
  const [t, rows, loose] = await Promise.all([getTranslations("mill"), packingHistory(user.companyId, my), looseRice(sql, user.companyId, my)]);

  const days = lastDays(14);
  const bagDays = days.map((date) => ({ date, bags: rows.filter((p) => p.date === date).reduce((s, p) => s + p.bags, 0) }));
  const top = Math.max(1, ...bagDays.map((d) => d.bags));
  const packedKg = rows.reduce((s, p) => s + p.bags * p.sizeKg, 0);
  const looseKg = loose.reduce((s, b) => s + b.items.reduce((x, i) => x + i.looseKg, 0), 0);
  const share = packedKg + looseKg ? (packedKg / (packedKg + looseKg)) * 100 : null;
  const sizes = [...new Set(rows.map((p) => p.size))].map((size) => ({ size, bags: rows.filter((p) => p.size === size).reduce((s, p) => s + p.bags, 0) }));
  const maxSize = Math.max(1, ...sizes.map((s) => s.bags));

  const tiles = [
    { key: "bags", label: t("bk.bags"), big: <>{nf(bagDays[13].bags)}<i>{t("unit.bags")}</i></>, sub: t("bk.bags14", { n: nf(bagDays.reduce((s, d) => s + d.bags, 0)) }),
      mini: <span className="pk-cols">{bagDays.map((d) => <i key={d.date} style={{ height: `${(d.bags / top) * 100}%` }} />)}</span>,
      panel: <div className="pk-bags"><DayBars days={namedDays(bagDays, my ? "my-MM" : "en-GB")} title={t("prod.bagged")} /></div> },
    { key: "share", label: t("rx.share"), big: share == null ? "—" : <>{share.toFixed(0)}<i>%</i></>, sub: t("rx.shareSub", { kg: nf(looseKg) }),
      mini: <Gauge v={share} lo={0} hi={100} label={t("rx.shareSub", { kg: nf(looseKg) })} />,
      panel: <>
        <div className="pk-head"><h2>{t("rx.stillLoose")}</h2><Link href="/production/packing" className="fa-jlink">{t("pk.title")}</Link></div>
        {loose.length === 0 ? <p className="ml-quiet">{t("pk.nothing")}</p> : (
          <ul className="pk-lots">
            {loose.flatMap((b) => b.items.map((i) => (
              <li key={b.batchId + i.itemId}>
                <Link href={`/production/packing?batch=${encodeURIComponent(b.batchNo)}`}>
                  <b>{b.batchNo}</b><span className="pk-lot-who">{i.name}</span><span />
                  <span className="pk-lot-n">{nf(i.looseKg)} <small>{t("unit.kg")}</small></span>
                </Link>
              </li>
            )))}
          </ul>
        )}
      </> },
    { key: "sizes", label: t("rx.sizes"), big: <>{nf(packedKg)}<i>{t("unit.kg")}</i></>, sub: t("rx.sizesSub", { n: rows.length }),
      mini: <span className="pk-split stg">{sizes.map((s, i) => <i key={s.size} className={["waiting", "drying", "toMill", "toPack"][i % 4]} style={{ flexGrow: s.bags }} />)}</span>,
      panel: <>
        <div className="pk-head"><h2>{t("rx.sizes")}</h2></div>
        <ul className="pk-lots">
          {sizes.map((s) => (
            <li key={s.size}><span className="pk-lot-row"><b>{s.size}</b><span />
              <span className="pk-lot-bar"><i className="own" style={{ width: `${(s.bags / maxSize) * 100}%` }} /></span>
              <span className="pk-lot-n">{nf(s.bags)} <small>{t("unit.bags")}</small></span></span></li>
          ))}
        </ul>
      </> },
  ];

  const data: DataRow[] = rows.map((p) => ({
    key: p.id,
    searchText: `${p.no} ${p.batchNo} ${p.product} ${p.variety} ${p.size} ${p.docNo ?? ""}`.toLowerCase(),
    facet: { variety: p.variety, size: p.size, posted: p.docId ? "yes" : "no" },
    sort: { no: p.no, date: dateSort(p.date), kg: p.bags * p.sizeKg },
    csv: { no: p.no, date: p.date, batch: p.batchNo, product: p.product, size: p.size, bags: p.bags, kg: p.bags * p.sizeKg,
           bag: p.bag ?? "", doc: p.docNo ?? "" },
    node: (
      <tr key={p.id}>
        <td className="nowrap"><Link href={`/production/${p.batchNo}`} className="fa-jlink">{p.no}</Link></td>
        <td className="nowrap">{p.date}</td>
        <td className="nowrap"><Link href={`/production/${p.batchNo}`} className="fa-jlink">{p.batchNo}</Link></td>
        <td>{p.product}</td>
        <td className="nowrap">{p.size}</td>
        <td className="r">{nf(p.bags)}</td>
        <td className="r">{nf(p.bags * p.sizeKg)}</td>
        <td>{p.bag ?? t("pk.noEmpty")}</td>
        <td className="nowrap">{p.docId ? <Link href={`/documents/${p.docId}`} className="fa-jlink">{p.docNo}</Link>
          : <span className="ml-sub">{t("rx.recordOnly")} <Hint text={t("rx.recordOnlyHint")} /></span>}</td>
      </tr>
    ),
  }));
  return (
    <MillRecords title={t("rec.packing")} lead={t("rec.packingLead")} actions={
      <Link href="/production/packing" className="ml-btn">{t("pk.title")}</Link>
    } above={rows.length > 0 && <KpiBoard label={t("rx.figures")} initial="bags" tiles={tiles} />}>
      {rows.length === 0 ? (
        <div className="fa-empty"><strong>{t("rec.none")}</strong><span>{t("rec.packingEmpty")}</span></div>
      ) : (
        <DataTable rows={data} storageKey="mill-packing" dateKey="date" csvFilename="packing.csv" searchPlaceholder={t("rec.search")}
          defaultSort={{ key: "date", dir: "desc" }} initialQuery={query}
          filters={[
            varietyFilter(t, rows),
            { key: "size", allLabel: t("rec.allSizes"), label: t("pk.size"), options: sizes.map((s) => ({ value: s.size, label: s.size })) },
            { key: "posted", allLabel: t("rx.allPosted"), label: t("rec.doc"),
              options: [{ value: "yes", label: t("rx.posted") }, { value: "no", label: t("rx.recordOnly") }] },
          ]}
          columns={[
            { key: "no", label: t("rec.no"), sortable: true }, { key: "date", label: t("rec.date"), sortable: true },
            { key: "batch", label: t("rec.millBatch") }, { key: "product", label: t("rec.product") }, { key: "size", label: t("pk.size") },
            { key: "bags", label: t("pk.bags"), align: "r" }, { key: "kg", label: t("rec.kg"), sortable: true, align: "r" },
            { key: "bag", label: t("pk.empty") }, { key: "doc", label: t("rec.doc") },
          ]} />
      )}
    </MillRecords>
  );
}

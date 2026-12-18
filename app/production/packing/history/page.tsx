import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { packingHistory } from "@/lib/mill-batches";
import { MillRecords } from "@/components/production-bits";
import { DataTable, type DataRow } from "@/components/data-table";

const nf = (v: number) => Math.round(v).toLocaleString("en-US");

/** Packing lots (FG-): rice from a milled batch in bags, with the stock adjustment each posted. */
export default async function PackingHistory() {
  const user = await requireUser();
  const my = (await getLocale()) === "my";
  const [t, rows] = await Promise.all([getTranslations("mill"), packingHistory(user.companyId, my)]);
  const data: DataRow[] = rows.map((p) => ({
    key: p.id,
    searchText: `${p.no} ${p.batchNo} ${p.product} ${p.size} ${p.docNo ?? ""}`.toLowerCase(),
    facet: { size: p.size },
    sort: { no: p.no, date: p.date, kg: p.bags * p.sizeKg },
    csv: { no: p.no, date: p.date, batch: p.batchNo, product: p.product, size: p.size, bags: p.bags, kg: p.bags * p.sizeKg,
           bag: p.bag ?? "", doc: p.docNo ?? "" },
    node: (
      <tr key={p.id}>
        <td className="nowrap">{p.no}</td>
        <td className="nowrap">{p.date}</td>
        <td className="nowrap"><Link href={`/production/${p.batchNo}`} className="fa-jlink">{p.batchNo}</Link></td>
        <td>{p.product}</td>
        <td className="nowrap">{p.size}</td>
        <td className="r">{nf(p.bags)}</td>
        <td className="r">{nf(p.bags * p.sizeKg)}</td>
        <td>{p.bag ?? t("pk.noEmpty")}</td>
        <td className="nowrap">{p.docId ? <Link href={`/documents/${p.docId}`} className="fa-jlink">{p.docNo}</Link> : "—"}</td>
      </tr>
    ),
  }));
  return (
    <MillRecords title={t("rec.packing")} hint={t("rec.packingLead")} actions={
      <Link href="/production/packing" className="ml-btn">{t("pk.title")}</Link>
    }>
      {rows.length === 0 ? (
        <div className="fa-empty"><strong>{t("rec.none")}</strong><span>{t("rec.packingEmpty")}</span></div>
      ) : (
        <DataTable rows={data} storageKey="mill-packing" csvFilename="packing.csv" searchPlaceholder={t("rec.search")}
          defaultSort={{ key: "date", dir: "desc" }}
          filters={[{ key: "size", allLabel: t("rec.allSizes"), label: t("pk.size"),
            options: [...new Set(rows.map((p) => p.size))].map((s) => ({ value: s, label: s })) }]}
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

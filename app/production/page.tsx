import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { millingHistory } from "@/lib/mill-batches";
import { MillRecords } from "@/components/production-bits";
import { DataTable, type DataRow } from "@/components/data-table";

const nf = (v: number) => Math.round(v).toLocaleString("en-US");
const TONE = { planned: "ready", milled: "posted", cancelled: "none" } as const;

/** Milling batches (MIL-): planned, milled with what they made and posted, or cancelled. */
export default async function Batches() {
  const user = await requireUser();
  const my = (await getLocale()) === "my";
  const [t, rows] = await Promise.all([getTranslations("mill"), millingHistory(user.companyId, my)]);
  const data: DataRow[] = rows.map((b) => {
    const paddy = b.dryKg ?? b.kg;
    const yieldPct = b.riceKg && paddy ? (b.riceKg / paddy) * 100 : null;
    const source = b.own ? `${b.variety}, ${t("ownPaddy")}` : `${b.label}, ${b.variety}`;
    return {
      key: b.id,
      searchText: `${b.no} ${source} ${b.dryNo ?? ""} ${b.operator} ${b.docNo ?? ""}`.toLowerCase(),
      facet: { status: b.status, whose: b.own ? "own" : "cus", line: b.line },
      sort: { no: b.no, start: b.startsAt, paddy, rice: b.riceKg ?? -1 },
      csv: { no: b.no, start: b.startsAt, source, dry: b.dryNo ?? "", paddy, line: b.line, status: t(`rec.st.${b.status}`),
             rice: b.riceKg ?? "", yield: yieldPct?.toFixed(1) ?? "", packed: b.packedKg || "", doc: b.docNo ?? "" },
      node: (
        <tr key={b.id}>
          <td className="nowrap"><Link href={`/production/${b.no}`} className="fa-jlink">{b.no}</Link></td>
          <td className="nowrap">{b.startsAt}</td>
          <td>{source}{b.dryNo && <span className="ml-sub"> {t("out.driedIn", { no: b.dryNo })}</span>}</td>
          <td className="r">{nf(paddy)}{b.tins ? <span className="ml-sub"> ({nf(b.tins)} {t("unit.tins")})</span> : null}</td>
          <td className="nowrap">{t("lineName", { n: b.line })}, {t(`plan.${b.shift}`)}</td>
          <td><span className={`fa-pill ${TONE[b.status]}`}>{t(`rec.st.${b.status}`)}</span></td>
          <td className="r">{b.riceKg != null ? nf(b.riceKg) : "—"}</td>
          <td className="r">{yieldPct != null ? `${yieldPct.toFixed(1)}%` : "—"}</td>
          <td className="r">{b.packedKg ? nf(b.packedKg) : "—"}</td>
          <td className="nowrap">{b.docId ? <Link href={`/documents/${b.docId}`} className="fa-jlink">{b.docNo}</Link> : "—"}</td>
        </tr>
      ),
    };
  });
  return (
    <MillRecords title={t("rec.mill")} hint={t("rec.millLead")} actions={<>
      <Link href="/production/output" className="ml-btn ghost">{t("out.title")}</Link>
      <Link href="/production/packing" className="ml-btn ghost">{t("pk.title")}</Link>
      <Link href="/production/new" className="ml-btn">{t("plan.title")}</Link>
    </>}>
      {rows.length === 0 ? (
        <div className="fa-empty"><strong>{t("rec.none")}</strong><span>{t("rec.millEmpty")}</span></div>
      ) : (
        <DataTable rows={data} storageKey="mill-batches" csvFilename="milling-batches.csv" searchPlaceholder={t("rec.search")}
          defaultSort={{ key: "start", dir: "desc" }}
          filters={[
            { key: "status", allLabel: t("rec.allStatus"), label: t("rec.status"),
              options: (["planned", "milled", "cancelled"] as const).map((s) => ({ value: s, label: t(`rec.st.${s}`) })) },
            { key: "whose", allLabel: t("rec.allWhose"), label: t("rec.whose"),
              options: [{ value: "own", label: t("ownPaddy") }, { value: "cus", label: t("rec.cusPaddy") }] },
            { key: "line", allLabel: t("rec.allLines"), label: t("plan.line"),
              options: ["A", "B"].map((l) => ({ value: l, label: t("lineName", { n: l }) })) },
          ]}
          columns={[
            { key: "no", label: t("rec.no"), sortable: true }, { key: "start", label: t("plan.start"), sortable: true },
            { key: "source", label: t("rec.source") }, { key: "paddy", label: t("rec.paddyKg"), sortable: true, align: "r" },
            { key: "line", label: t("plan.line") }, { key: "status", label: t("rec.status") },
            { key: "rice", label: t("rec.riceKg"), sortable: true, align: "r" }, { key: "yield", label: t("out.yield"), align: "r" },
            { key: "packed", label: t("rec.packedKg"), align: "r" }, { key: "doc", label: t("rec.doc") },
          ]} />
      )}
    </MillRecords>
  );
}

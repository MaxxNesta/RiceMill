import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { dryingHistory } from "@/lib/mill-batches";
import { MillRecords } from "@/components/production-bits";
import { DataTable, type DataRow } from "@/components/data-table";

const nf = (v: number) => Math.round(v).toLocaleString("en-US");
const TONE = { drying: "due", dried: "ready", milling: "ready", milled: "posted", cancelled: "none" } as const;

/** Dryer loads (DRY-): in, out, the weight lost, and the milling batch each went into. */
export default async function DryingHistory() {
  const user = await requireUser();
  const my = (await getLocale()) === "my";
  const [t, rows] = await Promise.all([getTranslations("mill"), dryingHistory(user.companyId, my)]);
  const data: DataRow[] = rows.map((d) => {
    const source = d.own ? `${d.variety}, ${t("ownPaddy")}` : `${d.label}, ${d.variety}`;
    const shrink = d.dryKg ? ((d.kg - d.dryKg) / d.kg) * 100 : null;
    return {
      key: d.id,
      searchText: `${d.no} ${source} ${d.dryer} ${d.millNo ?? ""}`.toLowerCase(),
      facet: { status: d.status, dryer: d.dryer },
      sort: { no: d.no, start: d.startedAt, kg: d.kg },
      csv: { no: d.no, start: d.startedAt, end: d.endedAt ?? "", source, dryer: d.dryer, kg: d.kg,
             moisture: `${d.moistureIn}${d.moistureOut != null ? ` > ${d.moistureOut}` : ""}`, dry: d.dryKg ?? "",
             shrink: shrink?.toFixed(1) ?? "", fuel: d.fuelKg ?? "", status: t(`rec.st.${d.status}`), mill: d.millNo ?? "" },
      node: (
        <tr key={d.id}>
          <td className="nowrap">{d.no}</td>
          <td className="nowrap">{d.startedAt}</td>
          <td className="nowrap">{d.endedAt ?? "—"}</td>
          <td>{source}</td>
          <td className="nowrap">{d.dryer}</td>
          <td className="r">{nf(d.kg)}</td>
          <td className="r nowrap">{d.moistureIn}%{d.moistureOut != null && ` → ${d.moistureOut}%`}</td>
          <td className="r">{d.dryKg ? nf(d.dryKg) : "—"}</td>
          <td className="r">{shrink != null ? `${shrink.toFixed(1)}%` : "—"}</td>
          <td className="r">{d.fuelKg ? nf(d.fuelKg) : "—"}</td>
          <td><span className={`fa-pill ${TONE[d.status]}`}>{t(`rec.st.${d.status}`)}</span></td>
          <td className="nowrap">{d.millNo ? <Link href={`/production/${d.millNo}`} className="fa-jlink">{d.millNo}</Link> : "—"}</td>
        </tr>
      ),
    };
  });
  return (
    <MillRecords title={t("rec.drying")} hint={t("rec.dryingLead")} actions={
      <Link href="/production/drying" className="ml-btn">{t("dr.startSubmit")}</Link>
    }>
      {rows.length === 0 ? (
        <div className="fa-empty"><strong>{t("rec.none")}</strong><span>{t("rec.dryingEmpty")}</span></div>
      ) : (
        <DataTable rows={data} storageKey="mill-drying" csvFilename="drying.csv" searchPlaceholder={t("rec.search")}
          defaultSort={{ key: "start", dir: "desc" }}
          filters={[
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

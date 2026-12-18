import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { intakeHistory } from "@/lib/mill-batches";
import { MillRecords } from "@/components/production-bits";
import { DataTable, type DataRow } from "@/components/data-table";

const nf = (v: number, d = 0) => v.toLocaleString("en-US", { maximumFractionDigits: d });

/** Paddy weighed in: the mill's own, bought on a purchase invoice, and customers' lots (CUS-). */
export default async function IntakeHistory() {
  const user = await requireUser();
  const my = (await getLocale()) === "my";
  const [t, rows] = await Promise.all([getTranslations("mill"), intakeHistory(user.companyId, my)]);
  const data: DataRow[] = rows.map((r) => {
    const kind = r.own ? t("ownPaddy") : t("rec.cusPaddy");
    return {
      key: r.key,
      searchText: `${r.no} ${r.party} ${r.variety}`.toLowerCase(),
      facet: { whose: r.own ? "own" : "cus" },
      sort: { date: r.date, no: r.no, kg: r.kg },
      csv: { date: r.date, no: r.no, whose: kind, party: r.party, variety: r.variety, kg: r.kg, tins: nf(r.tins, 2),
             amount: r.amount ?? "", milled: r.milledTins ?? "" },
      node: (
        <tr key={r.key}>
          <td className="nowrap">{r.date}</td>
          <td className="nowrap">{r.docId ? <Link href={`/documents/${r.docId}`} className="fa-jlink">{r.no}</Link>
            : <Link href="/production/customers" className="fa-jlink">{r.no}</Link>}</td>
          <td><span className={`fa-pill ${r.own ? "posted" : "ready"}`}>{kind}</span></td>
          <td>{r.party}</td>
          <td>{r.variety}</td>
          <td className="r">{nf(r.kg)}</td>
          <td className="r">{nf(r.tins, 2)}</td>
          <td className="r">{r.amount != null ? nf(r.amount) : "—"}</td>
          <td className="r">{r.milledTins != null ? t("rec.milledOf", { n: nf(r.milledTins, 2), of: nf(r.tins, 2) }) : "—"}</td>
        </tr>
      ),
    };
  });
  return (
    <MillRecords title={t("rec.intake")} hint={t("rec.intakeLead")} actions={<>
      <Link href="/production/customers" className="ml-btn ghost">{t("tab.customers")}</Link>
      <Link href="/production/intake" className="ml-btn">{t("in.title")}</Link>
    </>}>
      {rows.length === 0 ? (
        <div className="fa-empty"><strong>{t("rec.none")}</strong><span>{t("rec.intakeEmpty")}</span></div>
      ) : (
        <DataTable rows={data} storageKey="mill-intake" csvFilename="paddy-intake.csv" searchPlaceholder={t("rec.search")}
          defaultSort={{ key: "date", dir: "desc" }}
          filters={[{ key: "whose", allLabel: t("rec.allWhose"), label: t("rec.whose"),
            options: [{ value: "own", label: t("ownPaddy") }, { value: "cus", label: t("rec.cusPaddy") }] }]}
          columns={[
            { key: "date", label: t("rec.date"), sortable: true }, { key: "no", label: t("rec.no"), sortable: true },
            { key: "whose", label: t("rec.whose") }, { key: "party", label: t("rec.party") }, { key: "variety", label: t("rec.variety") },
            { key: "kg", label: t("rec.paddyKg"), sortable: true, align: "r" }, { key: "tins", label: t("rec.tins"), align: "r" },
            { key: "amount", label: t("rec.amount"), align: "r" }, { key: "milled", label: t("rec.milled"), align: "r" },
          ]} />
      )}
    </MillRecords>
  );
}

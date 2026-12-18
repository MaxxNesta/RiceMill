import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { batchOutput, millingHistory, packingHistory } from "@/lib/mill-batches";
import { MillPage } from "@/components/production-bits";

const nf = (v: number) => Math.round(v).toLocaleString("en-US");
const TONE = { planned: "ready", milled: "posted", cancelled: "none" } as const;

/** One milling batch: where its paddy came from, what it made and posted, and the packing lots taken from it. */
export default async function BatchPage({ params }: { params: Promise<{ no: string }> }) {
  const { no } = await params;
  const user = await requireUser();
  const my = (await getLocale()) === "my";
  const [b] = await millingHistory(user.companyId, my, decodeURIComponent(no));
  if (!b) notFound();
  const [t, out, packs] = await Promise.all([
    getTranslations("mill"), batchOutput(user.companyId, my, b), packingHistory(user.companyId, my, b.id),
  ]);
  const paddy = b.dryKg ?? b.kg;
  const source = b.own ? `${b.variety}, ${t("ownPaddy")}` : `${b.label}, ${b.variety}`;
  const made = out.reduce((s, l) => s + l.kg, 0);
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
      <Link href="/production" className="ml-back"><ArrowLeft size={14} aria-hidden="true" /> {t("rec.mill")}</Link>
      <header className="ml-top">
        <div><h1>{b.no} <span className={`fa-pill ${TONE[b.status]}`}>{t(`rec.st.${b.status}`)}</span></h1></div>
        <div className="ml-acts">
          {b.status === "planned" && <Link href="/production/output" className="ml-btn">{t("out.title")}</Link>}
          {b.status === "milled" && b.own && <Link href="/production/packing" className="ml-btn">{t("pk.title")}</Link>}
          {!b.own && <Link href="/production/customers" className="ml-btn ghost">{t("tab.customers")}</Link>}
        </div>
      </header>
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
                    <tr key={p.id}><td>{p.no}</td><td>{p.date}</td><td>{p.product}</td><td>{p.size}</td>
                      <td className="r">{nf(p.bags)}</td><td className="r">{nf(p.bags * p.sizeKg)}</td>
                      <td>{p.docId ? <Link href={`/documents/${p.docId}`} className="fa-jlink">{p.docNo}</Link> : "—"}</td></tr>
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

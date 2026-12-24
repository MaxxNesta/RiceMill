import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { intakeHistory, lastDays, dateSort } from "@/lib/mill-batches";
import { namedDays } from "@/lib/factory";
import { MillRecords, Gauge, Meter, whoseFilter, varietyFilter } from "@/components/production-bits";
import { DataTable, type DataRow } from "@/components/data-table";
import { KpiBoard } from "@/components/kpi-board";
import { DayBars } from "@/components/day-bars";

const nf = (v: number, d = 0) => v.toLocaleString("en-US", { maximumFractionDigits: d });
const q = (path: string, no: string) => `${path}?q=${encodeURIComponent(no)}`;

/** Paddy weighed in: the mill's own, bought on a purchase invoice, and customers' lots (CUS-), each linked on to where it went. */
export default async function IntakeHistory({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q: query } = await searchParams;
  const user = await requireUser();
  const my = (await getLocale()) === "my";
  const [t, rows] = await Promise.all([getTranslations("mill"), intakeHistory(user.companyId, my)]);

  const days = lastDays(14), from30 = lastDays(30)[0];
  const inDays = days.map((date) => ({ date, bags: rows.filter((r) => r.date === date).reduce((s, r) => s + r.kg, 0) }));
  const own14 = rows.filter((r) => r.own && r.date >= days[0]).reduce((s, r) => s + r.kg, 0);
  const cus14 = rows.filter((r) => !r.own && r.date >= days[0]).reduce((s, r) => s + r.kg, 0);
  const lots = rows.filter((r) => !r.own), lotTins = lots.reduce((s, r) => s + r.tins, 0), milledTins = lots.reduce((s, r) => s + (r.milledTins ?? 0), 0);
  const bought = rows.filter((r) => r.own && r.date >= from30);
  const top = Math.max(1, ...inDays.map((d) => d.bags));
  const milledText = t("rx.waitingSub", { n: nf(milledTins, 1), of: nf(lotTins, 1) });

  const tiles = [
    { key: "in", label: t("rx.in14"), big: <>{nf(own14 + cus14)}<i>{t("unit.kg")}</i></>, sub: t("rx.inToday", { kg: nf(inDays[13].bags) }),
      mini: <span className="pk-cols">{inDays.map((d) => <i key={d.date} style={{ height: `${(d.bags / top) * 100}%` }} />)}</span>,
      panel: <div className="pk-bags"><DayBars days={namedDays(inDays, my ? "my-MM" : "en-GB")} title={t("rx.in14")} kind="kg" />
        <p className="ml-quiet pk-note">{t("rx.ownShare", { own: nf(own14), cus: nf(cus14) })}</p></div> },
    { key: "waiting", label: t("rx.waiting"), big: <>{nf(lotTins - milledTins, 1)}<i>{t("unit.tins")}</i></>, sub: milledText,
      mini: <Gauge v={lotTins ? (milledTins / lotTins) * 100 : null} lo={0} hi={100} label={milledText} />,
      panel: <>
        <div className="pk-head"><h2>{t("rx.waiting")}</h2><Link href="/production/customers" className="fa-jlink">{t("tab.customers")}</Link></div>
        <ul className="pk-lots">
          {lots.filter((l) => l.tins > (l.milledTins ?? 0)).map((l) => (
            <li key={l.key}>
              <Link href={q("/production/intake/history", l.no)}>
                <b>{l.no}</b><span className="pk-lot-who">{l.party}, {l.variety}</span>
                <span className="pk-lot-bar"><i className="own" style={{ width: `${((l.milledTins ?? 0) / l.tins) * 100}%` }} /></span>
                <span className="pk-lot-n">{t("rec.milledOf", { n: nf(l.milledTins ?? 0, 1), of: nf(l.tins, 1) })}</span>
              </Link>
            </li>
          ))}
        </ul>
      </> },
    { key: "bought", label: t("rx.bought"), big: <>{nf(bought.reduce((s, r) => s + (r.amount ?? 0), 0))}<i>{t("unit.mmk")}</i></>,
      sub: t("rx.boughtSub", { kg: nf(bought.reduce((s, r) => s + r.kg, 0)), n: bought.length }),
      panel: <>
        <div className="pk-head"><h2>{t("rx.bought")}</h2></div>
        <ul className="pk-lots">
          {bought.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8).map((r) => (
            <li key={r.key}><Link href={`/documents/${r.docId}`}><b>{r.no}</b><span className="pk-lot-who">{r.date}, {r.party}</span><span />
              <span className="pk-lot-n">{nf(r.amount ?? 0)} <small>{t("unit.mmk")}</small></span></Link></li>
          ))}
        </ul>
      </> },
  ];

  const data: DataRow[] = rows.map((r) => {
    const kind = r.own ? t("ownPaddy") : t("rec.cusPaddy");
    const next = [...r.dryNos.map((no) => ({ no, href: q("/production/drying/history", no) })), ...r.milNos.map((no) => ({ no, href: `/production/${no}` }))];
    const milled = r.milledTins != null ? t("rec.milledOf", { n: nf(r.milledTins, 2), of: nf(r.tins, 2) }) : "";
    return {
      key: r.key,
      searchText: `${r.no} ${r.party} ${r.variety} ${r.dryNos.join(" ")} ${r.milNos.join(" ")}`.toLowerCase(),
      facet: { whose: r.own ? "own" : r.partyId ?? "cus", variety: r.variety },
      sort: { date: dateSort(r.date), no: r.no, kg: r.kg },
      csv: { date: r.date, no: r.no, whose: kind, party: r.party, variety: r.variety, kg: r.kg, tins: nf(r.tins, 2),
             amount: r.amount ?? "", milled: r.milledTins ?? "", next: next.map((x) => x.no).join(" ") },
      node: (
        <tr key={r.key}>
          <td className="nowrap">{r.date}</td>
          <td className="nowrap">{r.docId ? <Link href={`/documents/${r.docId}`} className="fa-jlink">{r.no}</Link>
            : <Link href="/production/customers" className="fa-jlink">{r.no}</Link>}</td>
          <td><span className={`fa-pill ${r.own ? "posted" : "ready"}`}>{kind}</span></td>
          <td>{r.partyId ? <Link href={`/partners/${r.partyId}`} className="fa-jlink">{r.party}</Link> : r.party || "—"}</td>
          <td>{r.variety}</td>
          <td className="r">{nf(r.kg)}</td>
          <td className="r">{nf(r.tins, 2)}</td>
          <td className="r">{r.amount != null ? nf(r.amount) : "—"}</td>
          <td className="nowrap">{r.milledTins != null ? <><Meter n={r.milledTins} of={r.tins} label={milled} />{milled}</> : "—"}</td>
          <td>{r.own ? <Link href={q("/production/records", r.variety)} className="ml-sub">{t("rx.pooled")}</Link>
            : next.length ? <span className="ml-links">{next.map((x) => <Link key={x.no} href={x.href} className="fa-jlink">{x.no}</Link>)}</span> : "—"}</td>
        </tr>
      ),
    };
  });
  return (
    <MillRecords title={t("rec.intake")} lead={t("rec.intakeLead")} actions={<>
      <Link href="/production/customers" className="ml-btn ghost">{t("tab.customers")}</Link>
      <Link href="/production/intake" className="ml-btn">{t("in.title")}</Link>
    </>} above={rows.length > 0 && <KpiBoard label={t("rx.figures")} initial="in" tiles={tiles} />}>
      {rows.length === 0 ? (
        <div className="fa-empty"><strong>{t("rec.none")}</strong><span>{t("rec.intakeEmpty")}</span></div>
      ) : (
        <DataTable rows={data} storageKey="mill-intake" dateKey="date" csvFilename="paddy-intake.csv" searchPlaceholder={t("rec.search")}
          defaultSort={{ key: "date", dir: "desc" }} initialQuery={query}
          filters={[whoseFilter(t, rows.map((r) => ({ customerId: r.own ? null : r.partyId, customer: r.party }))), varietyFilter(t, rows)]}
          columns={[
            { key: "date", label: t("rec.date"), sortable: true }, { key: "no", label: t("rec.no"), sortable: true },
            { key: "whose", label: t("rec.whose") }, { key: "party", label: t("rec.party") }, { key: "variety", label: t("rec.variety") },
            { key: "kg", label: t("rec.paddyKg"), sortable: true, align: "r" }, { key: "tins", label: t("rec.tins"), align: "r" },
            { key: "amount", label: t("rec.amount"), align: "r" }, { key: "milled", label: t("rec.milled") },
            { key: "next", label: t("rx.wentInto") },
          ]} />
      )}
    </MillRecords>
  );
}

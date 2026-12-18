"use client";

import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowUpRight, Check, Search } from "lucide-react";
import { Hint, Num } from "@/components/production-bits";

/** The road a customer's paddy takes, in order: each step is a filter. */
const STATUSES = ["received", "pending", "inProduction", "produced", "partReturned", "fullyReturned", "completed"] as const;
/** Steps where the mill owes something (rice or a settled fee) are the ones to act on. */
const TONE: Record<string, string> = { produced: " hot", partReturned: " hot", fullyReturned: " hot", completed: " done" };

export type CustomerRow = {
  name: string; status: string; received: number; milled: number; inStore: number;
  riceDueKg: number; riceReturnedKg: number; feeDue: number; feePaid: number;
  batches: { no: string; lot: { kind: string; no: string }; stage: string; tins: number; variety: string }[];
};

/** One thing the mill owes back: the open part as a big figure, the bar filled for what is settled. */
function Meter({ label, done, open, unit, doneText }: { label: string; done: number; open: number; unit: string; doneText: string }) {
  const total = done + open;
  return (
    <div className={`ml-cm${open > 0 ? " open" : ""}`}>
      <span className="ml-cm-label">{label}</span>
      <span className="ml-cm-big"><Num v={open > 0 ? open : done} unit={unit} /></span>
      <span className="ml-meter-bar" role="img" aria-label={`${label}: ${doneText}`}>
        <span style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
      </span>
      <span className="ml-cm-done">{doneText}</span>
    </div>
  );
}

/**
 * Customer paddy as one board: filter by where the paddy is, find a name,
 * pick a customer to see what is still owed and the batches behind it.
 */
export function CustomerBoard({ customers }: { customers: CustomerRow[] }) {
  const t = useTranslations("mill");
  const [status, setStatus] = useState("all");
  const [q, setQ] = useState("");
  // A total tile, when picked, keeps only the customers it counts and shows that figure on each row.
  const [focus, setFocus] = useState<null | "inStore" | "riceDueKg" | "feeDue">(null);
  const [sel, setSel] = useState(customers.find((c) => c.riceDueKg > 0 || c.feeDue > 0)?.name ?? customers[0]?.name);
  const n = (v: number) => Math.round(v).toLocaleString("en-US");
  const matched = customers.filter((c) => (status === "all" || c.status === status) && c.name.includes(q.trim()));
  const shown = focus ? matched.filter((c) => c[focus] > 0) : matched;
  const cur = shown.find((c) => c.name === sel) ?? shown[0];
  const sum = (k: "inStore" | "riceDueKg" | "feeDue" | "milled" | "riceReturnedKg" | "feePaid") => matched.reduce((s, c) => s + c[k], 0);
  const TOTALS = [
    { k: "inStore", label: t("cust.held"), unit: t("unit.tins"), done: sum("milled") },
    { k: "riceDueKg", label: t("cust.toReturn"), unit: t("unit.kg"), done: sum("riceReturnedKg") },
    { k: "feeDue", label: t("cust.owed"), unit: t("unit.mmk"), done: sum("feePaid") },
  ] as const;

  return (
    <>
      <div className="ml-filters">
        <div className="ml-chips" role="group" aria-label={t("cust.filter")}>
          <button type="button" aria-pressed={status === "all"} onClick={() => setStatus("all")}>{t("cust.all")}<b>{customers.length}</b></button>
          {STATUSES.map((s) => {
            const k = customers.filter((c) => c.status === s).length;
            return (
              <button key={s} type="button" className={TONE[s] ?? ""} aria-pressed={status === s} disabled={k === 0} onClick={() => setStatus(s)}>
                {t(`cust.status.${s}`)}<b>{k}</b>
              </button>
            );
          })}
          <Hint text={t("cust.note")} />
        </div>
        <label className="ml-search">
          <Search size={15} aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("cust.search")} aria-label={t("cust.search")} />
        </label>
      </div>

      <div className="pk pk-cust" style={{ ["--pk-photo" as string]: "url(/factory/yard/9.webp)" }}>
        <div className="pk-tiles pk-cust-tiles" role="group" aria-label={t("cust.totals")}>
          {TOTALS.map((x) => {
            const open = sum(x.k), all = open + x.done;
            return (
              <button key={x.k} type="button" className="pk-tile" aria-pressed={focus === x.k} onClick={() => setFocus(focus === x.k ? null : x.k)}>
                <span>{x.label}</span>
                <b>{n(open)}<i>{x.unit}</i></b>
                <small>{t("cust.nCust", { n: matched.filter((c) => c[x.k] > 0).length })}</small>
                <span className="pk-mini" aria-hidden="true"><span className="pk-meter"><i style={{ width: `${all ? (x.done / all) * 100 : 0}%` }} /></span></span>
              </button>
            );
          })}
        </div>

        <section className="pk-panel ml-cl" aria-label={t("cust.title")}>
          {shown.length === 0 ? <p className="ml-quiet">{t("cust.none")}</p> : (
            <ul>
              {shown.map((c) => (
                <li key={c.name}>
                  <button type="button" className={c.name === cur?.name ? "on" : ""} aria-pressed={c.name === cur?.name} onClick={() => setSel(c.name)}>
                    <span className="ml-cl-who">
                      <b>{c.name}</b>
                      <span className={`ml-stage${TONE[c.status] ?? ""}`}>{t(`cust.status.${c.status}`)}</span>
                    </span>
                    <span className="ml-cl-fig">
                      {focus ? <><Num v={c[focus]} unit={TOTALS.find((x) => x.k === focus)!.unit} /><small>{TOTALS.find((x) => x.k === focus)!.label}</small></>
                        : c.riceDueKg > 0 ? <><Num v={c.riceDueKg} unit={t("unit.kg")} /><small>{t("cust.toReturn")}</small></>
                        : c.feeDue > 0 ? <><Num v={c.feeDue} unit={t("unit.mmk")} /><small>{t("cust.owed")}</small></>
                        : c.inStore > 0 ? <><Num v={c.inStore} unit={t("unit.tins")} /><small>{t("cust.held")}</small></>
                        : <span className="ml-cl-ok"><Check size={16} aria-hidden="true" /> {t("cust.settled")}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="pk-panel ml-cd" aria-live="polite">
          {cur && (
            <>
              <header className="ml-cd-head">
                <h2>{cur.name}</h2>
                <span className={`ml-stage${TONE[cur.status] ?? ""}`}>{t(`cust.status.${cur.status}`)}</span>
              </header>
              <div className="ml-cd-meters">
                <Meter label={t("cust.paddy")} done={cur.milled} open={cur.inStore} unit={t("unit.tins")}
                  doneText={cur.inStore > 0 ? `${t("cust.inStore", { n: n(cur.inStore) })}, ${t("cust.milled", { n: n(cur.milled) })}` : t("cust.milled", { n: n(cur.milled) })} />
                <Meter label={t("cust.rice")} done={cur.riceReturnedKg} open={cur.riceDueKg} unit={t("unit.kg")}
                  doneText={cur.riceDueKg > 0 ? `${t("cust.toReturnN", { n: n(cur.riceDueKg) })}, ${t("cust.returned", { n: n(cur.riceReturnedKg) })}` : t("cust.returned", { n: n(cur.riceReturnedKg) })} />
                <Meter label={t("cust.fee")} done={cur.feePaid} open={cur.feeDue} unit={t("unit.mmk")}
                  doneText={cur.feeDue > 0 ? `${t("cust.owedN", { n: n(cur.feeDue) })}, ${t("cust.paid", { n: n(cur.feePaid) })}` : t("cust.paid", { n: n(cur.feePaid) })} />
              </div>

              <h3 className="ml-sec">{t("cust.batches")}</h3>
              {cur.batches.length === 0 ? <p className="ml-quiet">{t("cust.noBatches")}</p> : (
                <ul className="ml-cd-batches">
                  {cur.batches.map((b) => (
                    <li key={b.no}>
                      <Link href={`/production/${b.no}`} className={`k-${b.lot.kind}`}>
                        <b>{b.lot.no}</b>
                        <span>{b.variety}, {n(b.tins)} {t("unit.tins")}</span>
                        <span className="ml-cd-stage">{t(`stage.${b.stage}`)}</span>
                        <ArrowUpRight size={15} aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}

              {(cur.riceDueKg > 0 || cur.feeDue > 0) && (
                <div className="ml-cd-acts">
                  {cur.riceDueKg > 0 && <Link href="/sales/deliver" className="ml-btn">{t("cust.giveBack", { n: n(cur.riceDueKg) })}</Link>}
                  {cur.feeDue > 0 && <Link href="/sales/invoices" className="ml-btn ghost">{t("cust.takeFee", { n: n(cur.feeDue) })}</Link>}
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </>
  );
}

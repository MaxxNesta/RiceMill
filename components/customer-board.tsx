"use client";

import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Search } from "lucide-react";
import { Hint, Num } from "@/components/production-bits";
import { Count, Miss, PostStatus, usePost } from "@/components/stage-forms";
import { returnCustomerRice } from "@/lib/actions";
import { BACK_KEYS, type BackKey } from "@/lib/toll-rules";
import type { CustomerPaddy } from "@/lib/paddy";

/** The road a customer's paddy takes, in order: each step is a filter. */
const STATUSES = ["received", "pending", "produced", "partReturned", "fullyReturned", "completed"] as const;
/** Steps where the mill owes something (rice or a settled fee) are the ones to act on. */
const TONE: Record<string, string> = { produced: " hot", partReturned: " hot", fullyReturned: " hot", completed: " done" };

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

/** Rice handed back today: bags and loose kg of each product still owed; any part, never more than is owed. */
export function HandBack({ cust, bagKg, onDone }: { cust: Pick<CustomerPaddy, "id" | "name" | "due">; bagKg: Record<BackKey, number>; onDone?: (no: string, said: string) => void }) {
  const t = useTranslations("mill");
  const owed = BACK_KEYS.filter((k) => cust.due[k] > 0);
  const empty = () => Object.fromEntries(BACK_KEYS.map((k) => [k, { bags: 0, loose: 0 }])) as Record<BackKey, { bags: number; loose: number }>;
  const [rows, setRows] = useState(empty);
  const post = usePost(onDone, !!onDone);
  /** Everything still owed, in whole bags and the kg left over. */
  const all = () => setRows(Object.fromEntries(BACK_KEYS.map((k) => {
    const bags = bagKg[k] ? Math.floor(cust.due[k] / bagKg[k] + 1e-9) : 0;
    return [k, { bags, loose: Math.round((cust.due[k] - bags * bagKg[k]) * 100) / 100 }];
  })) as Record<BackKey, { bags: number; loose: number }>);
  const kg = Object.fromEntries(BACK_KEYS.map((k) => [k, rows[k].bags * bagKg[k] + rows[k].loose])) as Record<BackKey, number>;
  const over = owed.some((k) => kg[k] > cust.due[k] + 1e-9);
  const total = BACK_KEYS.reduce((s, k) => s + kg[k], 0);
  const set = (k: BackKey, f: "bags" | "loose", n: number) => setRows({ ...rows, [k]: { ...rows[k], [f]: n } });
  const n = (v: number) => Math.round(v).toLocaleString("en-US");
  const done = post.result && "ok" in post.result;

  return (
    <form className="ml-handback" onSubmit={(e) => {
      e.preventDefault();
      if (total > 0 && !over) post.run(async () => { const r = await returnCustomerRice({ key: post.key, customerId: cust.id, kg }); if ("ok" in r) setRows(empty()); return r; }, () => t("act.handedBack", { name: cust.name, kg: n(total) }));
    }}>
      <h3 className="ml-sec">{t("cust.handBack")}</h3>
      <button type="button" className="ml-btn ghost" onClick={all}>{t("cust.allOwed")}</button>
      <table className="ml-count-grid">
        <thead><tr><th /><th>{t("out.bags")}</th><th>{t("out.loose")}</th><th>{t("unit.kg")}</th></tr></thead>
        <tbody>
          {owed.map((k) => (
            <tr key={k}>
              <th scope="row">{t(`pname.${k}`)}<small className="ml-bagkg">{t("cust.owedKg", { n: n(cust.due[k]) })}</small></th>
              <td><Count label={`${t(`pname.${k}`)}: ${t("out.bags")}`} unit={t("unit.bags")} value={rows[k].bags} onChange={(v) => set(k, "bags", v)} disabled={!bagKg[k]} /></td>
              <td><Count label={`${t(`pname.${k}`)}: ${t("out.loose")}`} unit={t("unit.kg")} value={rows[k].loose} onChange={(v) => set(k, "loose", v)} /></td>
              <td className={`ml-count-kg${kg[k] > cust.due[k] + 1e-9 ? " ml-err" : ""}`}>{n(kg[k])}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Miss text={total <= 0 ? t("cust.fillIn") : ""} />
      {over && <p className="ml-err">{t("cust.overOwed")}</p>}
      <div className="ml-form-foot">
        <button type="submit" className="ml-btn" aria-busy={post.pending} disabled={total <= 0 || over || post.pending}>{t("cust.handBack")}</button>
        {done && !post.pending ? <span role="status" className="ml-quiet">{t("cust.handedBack")}</span> : <PostStatus post={post} />}
      </div>
    </form>
  );
}

/**
 * Customer paddy as one board: filter by where the paddy is, find a name,
 * pick a customer to see what is still owed, their lots, and hand rice back.
 */
export function CustomerBoard({ customers, bagKg, pick }: { customers: CustomerPaddy[]; bagKg: Record<BackKey, number>;
  /** The customer to open on, when sent here from their batch on the mill floor. */
  pick?: string }) {
  const t = useTranslations("mill");
  const [status, setStatus] = useState("all");
  const [q, setQ] = useState("");
  // A total tile, when picked, keeps only the customers it counts and shows that figure on each row.
  const [focus, setFocus] = useState<null | "inStore" | "riceDueKg" | "feeDue">(null);
  const [sel, setSel] = useState(customers.find((c) => c.id === pick)?.id ?? customers.find((c) => c.riceDueKg > 0 || c.feeDue > 0)?.id ?? customers[0]?.id);
  const n = (v: number) => Math.round(v).toLocaleString("en-US");
  const matched = customers.filter((c) => (status === "all" || c.status === status) && c.name.includes(q.trim()));
  const shown = focus ? matched.filter((c) => c[focus] > 0) : matched;
  const cur = shown.find((c) => c.id === sel) ?? shown[0];
  const sum = (k: "inStore" | "riceDueKg" | "feeDue" | "milled" | "riceReturnedKg" | "feePaid") => matched.reduce((s, c) => s + c[k], 0);
  const TOTALS = [
    { k: "inStore", label: t("cust.held"), unit: t("unit.tins"), done: sum("milled") },
    { k: "riceDueKg", label: t("cust.toReturn"), unit: t("unit.kg"), done: sum("riceReturnedKg") },
    { k: "feeDue", label: t("cust.owed"), unit: t("unit.mmk"), done: sum("feePaid") },
  ] as const;

  if (customers.length === 0) return (
    <p className="ml-quiet">{t("cust.empty")} <Link href="/production/intake" className="ml-rule-link">{t("in.title")}</Link></p>
  );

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
                <li key={c.id}>
                  <button type="button" className={c.id === cur?.id ? "on" : ""} aria-pressed={c.id === cur?.id} onClick={() => setSel(c.id)}>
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

              {cur.riceDueKg > 0 && <HandBack key={cur.id} cust={cur} bagKg={bagKg} />}

              <h3 className="ml-sec">{t("cust.lots")}</h3>
              {cur.lots.length === 0 ? <p className="ml-quiet">{t("cust.noLots")}</p> : (
                <ul className="ml-cd-batches">
                  {cur.lots.map((l) => (
                    <li key={l.id}>
                      <div className="k-cus">
                        <b>{l.no}</b>
                        <span>{l.variety}, {n(l.tins)} {t("unit.tins")}</span>
                        <span className="ml-cd-stage">{l.tinsLeft > 0 ? t("cust.lotWaiting", { left: n(l.tinsLeft), tins: n(l.tins) }) : t("cust.lotMilled")}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              {(cur.inStore > 0 || cur.feeDue > 0) && (
                <div className="ml-cd-acts">
                  {cur.inStore > 0 && <Link href="/production/output" className="ml-btn ghost">{t("out.title")}</Link>}
                  {cur.feeDue > 0 && <Link href={`/receivables/receive?partner=${cur.id}`} className="ml-btn ghost">{t("cust.takeFee", { n: n(cur.feeDue) })}</Link>}
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </>
  );
}

"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { ArrowUpRight } from "lucide-react";
import { Card, Hint, Num } from "@/components/production-bits";
import { deduct, roundMoney, type PaddyRule } from "@/lib/paddy-rules";
import { tollFee, type Keepable, type Settle, type TollRule } from "@/lib/toll-rules";
import { chargeTollFee, millPaddy, receivePaddy, type MillResult } from "@/lib/actions";
import type { PaddyVariety, Party } from "@/lib/paddy";

/**
 * The stage forms staff fill in on the floor: only what a scale, a meter or a
 * count shows; the panel beside each form works out weights, yields and
 * costs. Intake and output post real documents; drying and milling are
 * still previews.
 */

/** Paddy is dried to, and bought at, this moisture. */
const DRY_TO = 14;
const nf = (v: number) => Math.round(v).toLocaleString("en-US");

export type PaddyLot = { no: string; owner: string | null; variety: string; kg: number; moisture: number; costPerKg: number };

/** A number field with its unit inside; empty reads as 0. */
export function NumField({ label, value, onChange, unit, step = 1, wide = false }: {
  label: string; value: number; onChange: (v: number) => void; unit: string; step?: number; wide?: boolean;
}) {
  return (
    <label className={`ml-field${wide ? " wide" : ""}`}>{label}
      <span className="ml-input-unit"><input type="number" min="0" step={step} value={value} onChange={(e) => onChange(Number(e.target.value) || 0)} /><i>{unit}</i></span>
    </label>
  );
}

/** Pick lots of one owner: once one is ticked, the other owner's lots are greyed out. */
function LotPicker({ lots, picked, setPicked, empty }: { lots: PaddyLot[]; picked: string[]; setPicked: (p: string[]) => void; empty: string }) {
  const t = useTranslations("mill");
  const owner = lots.find((l) => picked.includes(l.no))?.owner;
  if (lots.length === 0) return <p className="ml-quiet">{empty}</p>;
  return (
    <div className="ml-pick">
      {lots.map((l) => {
        const on = picked.includes(l.no), off = picked.length > 0 && !on && l.owner !== owner;
        return (
          <label key={l.no} className={`k-${l.no.slice(0, 3).toLowerCase()}`}>
            <input type="checkbox" checked={on} disabled={off} onChange={() => setPicked(on ? picked.filter((p) => p !== l.no) : [...picked, l.no])} />
            <b>{l.no}</b>
            <span>{l.variety}, {l.owner ?? t("ownPaddy")}</span>
            <span className="ml-pick-fig">{nf(l.kg)} {t("unit.kg")}, {l.moisture}%</span>
          </label>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------ PUR / CUS -- */

export function IntakeForm({ suppliers, customers, varieties, rule }: {
  suppliers: Party[]; customers: Party[]; varieties: PaddyVariety[]; rule: PaddyRule;
}) {
  const t = useTranslations("mill");
  const [owner, setOwner] = useState<"OWN" | "CUSTOMER">("OWN");
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id ?? "");
  const [customerId, setCustomerId] = useState("");
  const [varietyId, setVarietyId] = useState(varieties[0]?.id ?? "");
  const [mode, setMode] = useState<"kg" | "tins">("kg");
  const [gross, setGross] = useState(9200);
  const [tare, setTare] = useState(6700);
  const [tins, setTins] = useState(120);
  const [moisture, setMoisture] = useState(17.5);
  const [impurity, setImpurity] = useState(1);
  const [price, setPrice] = useState(14200);
  const [transport, setTransport] = useState(60000);
  const [unloading, setUnloading] = useState(12000);
  const [bay, setBay] = useState<string | null>(null);
  const post = usePost();

  const v = varieties.find((x) => x.id === varietyId);
  if (!v) return <p className="ml-quiet">{t("act.noVariety")}</p>;
  const own = owner === "OWN";
  const perTin = v.kgPerTin;
  const net = mode === "kg" ? Math.max(0, gross - tare) : Math.round(tins * perTin * 100) / 100;
  // The mill's own rule (Production settings): water, impurities, or a lower price.
  const { waterKg: wet, dirtKg: dirt, payableKg: payable, priceCut, over } = deduct(rule, net, moisture, impurity);
  const owed = roundMoney(rule, (payable * price * (1 - priceCut / 100)) / perTin);
  const autoBay = !own ? "toll" : moisture > rule.target ? "wet" : "dry";
  const submit = () => post.run(() => receivePaddy({ key: post.key, supplierId, itemId: v.id, mode, gross, tare, tins, moisture, impurity, price }));

  return (
    <div className="ml-plan">
      <form className="ml-form mcard" onSubmit={(e) => { e.preventDefault(); if (own) submit(); }}>
        <fieldset className="ml-choice">
          <legend>{t("plan.whose")}</legend>
          <div className="ml-switch">
            <label><input type="radio" checked={own} onChange={() => setOwner("OWN")} /><b>{t("plan.own")}</b><span>{t("plan.ownSub")}</span></label>
            <label><input type="radio" checked={!own} onChange={() => setOwner("CUSTOMER")} /><b>{t("plan.cust")}</b><span>{t("plan.custSub")}</span></label>
          </div>
        </fieldset>
        <label className="ml-field">{own ? t("in.supplier") : t("plan.customer")}
          {own
            ? <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>{suppliers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            : <select value={customerId} onChange={(e) => setCustomerId(e.target.value)}><option value="" disabled>{t("act.noCustomer")}</option>{customers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}
        </label>
        <fieldset className="ml-choice ml-choice-sm">
          <legend>{t("plan.variety")}</legend>
          <div className="ml-switch">
            {varieties.map((x) => (
              <label key={x.id}><input type="radio" checked={varietyId === x.id} onChange={() => setVarietyId(x.id)} /><b>{x.name}</b><span>{t("plan.perTin", { kg: x.kgPerTin })}</span></label>
            ))}
          </div>
        </fieldset>

        <fieldset className="ml-choice ml-choice-sm ml-seg">
          <legend>{t("in.scale")}</legend>
          <div className="ml-switch">
            <label><input type="radio" checked={mode === "kg"} onChange={() => setMode("kg")} /><b>{t("in.byWeight")}</b></label>
            <label><input type="radio" checked={mode === "tins"} onChange={() => setMode("tins")} /><b>{t("in.byTins")}</b></label>
          </div>
        </fieldset>
        <div className="ml-fields">
          {mode === "kg" ? <>
            <NumField label={t("in.gross")} value={gross} onChange={setGross} unit={t("unit.kg")} />
            <NumField label={t("in.tare")} value={tare} onChange={setTare} unit={t("unit.kg")} />
          </> : <NumField label={t("in.tins")} value={tins} onChange={setTins} unit={t("unit.tins")} />}
          <NumField label={t("plan.moisture")} value={moisture} onChange={setMoisture} unit="%" step={0.1} />
          <NumField label={t("in.impurity")} value={impurity} onChange={setImpurity} unit="%" step={0.1} />
          {own && <>
            <NumField label={t("in.price")} value={price} onChange={setPrice} unit={t("unit.mmk")} />
            <NumField label={t("in.transport")} value={transport} onChange={setTransport} unit={t("unit.mmk")} />
            <NumField label={t("in.unloading")} value={unloading} onChange={setUnloading} unit={t("unit.mmk")} />
          </>}
          <label className="ml-field">{t("in.bay")}
            <select value={bay ?? autoBay} onChange={(e) => setBay(e.target.value)}>
              {["wet", "dry", "toll"].map((b) => <option key={b} value={b}>{t(`bay.${b}`)}</option>)}
            </select>
          </label>
        </div>
        <div className="ml-form-foot">
          <button type="submit" className="ml-btn" disabled={!own || post.pending || net <= 0 || owed <= 0}>{t("in.title")}</button>
          {own ? <PostStatus post={post} /> : <Hint text={t("in.custNotPosted")} />}
        </div>
      </form>

      <aside className="ml-plan-side ml-one">
        <Card title={t("form.auto")}>
          <div className="ml-est">
            <div className="big"><span>{t("in.net")}</span><b><Num v={net} unit={t("unit.kg")} /></b>
              <small>{t("in.asTins", { n: (net / perTin).toFixed(1) })}</small></div>
            <div><span>{t("in.deduct")} <Hint text={t("in.deductHint")} /></span><b className="warn"><Num v={wet + dirt} unit={t("unit.kg")} /></b>
              <small>{t("in.deductSplit", { wet: nf(wet), dirt: nf(dirt) })}</small>
              {priceCut > 0 && <small>{t("set.priceCut", { pct: priceCut })}</small>}
              {over && <small className="ml-err">{t("set.over")}</small>}
              <small><Link href="/production/settings" className="ml-rule-link">{t("in.byRule", { method: t(`set.m.${rule.method}`) })}</Link></small></div>
            {own ? <>
              <div><span>{t("in.payable")}</span><b><Num v={payable} unit={t("unit.kg")} /></b></div>
              <div><span>{t("in.owed")}</span><b><Num v={owed} unit={t("unit.mmk")} /></b>
                <small>{t("in.perKg", { mmk: nf(net ? owed / net : 0) })}</small>
                {transport + unloading > 0 && <small>{t("in.plusCosts", { v: nf(transport + unloading) })}</small>}</div>
            </> : <div><span>{t("in.payable")}</span><small>{t("in.tollNote")}</small></div>}
          </div>
        </Card>
        {own && <Card title={t("form.posts")}>
          <PostResult post={post} what={t("in.posts", { kg: nf(net), mmk: nf(owed) })} />
        </Card>}
      </aside>
    </div>
  );
}

/* ------------------------------------------------------------------ DRY -- */

export function DryingForm({ lots, dryers, seq }: { lots: PaddyLot[]; dryers: string[]; seq: string }) {
  const t = useTranslations("mill");
  const [picked, setPicked] = useState<string[]>(lots[0] ? [lots[0].no] : []);
  const [finalM, setFinalM] = useState(DRY_TO);
  const [finalKg, setFinalKg] = useState(0);
  const [husk, setHusk] = useState(0);
  const sel = lots.filter((l) => picked.includes(l.no));
  const inKg = sel.reduce((s, l) => s + l.kg, 0);
  const inM = inKg ? sel.reduce((s, l) => s + l.kg * l.moisture, 0) / inKg : 0;
  // Water leaves, dry matter stays: the weight the moisture alone explains.
  const expected = inKg * (100 - inM) / (100 - finalM);
  const out = finalKg || expected;
  const extra = expected - out;
  const cost = sel.reduce((s, l) => s + l.kg * l.costPerKg, 0);
  const toll = sel.length > 0 && sel[0].owner !== null;

  return (
    <div className="ml-plan">
      <form className="ml-form mcard" onSubmit={(e) => e.preventDefault()}>
        <fieldset className="ml-plain">
          <legend>{t("dr.lots")} <Hint text={t("form.oneOwner")} /></legend>
          <LotPicker lots={lots} picked={picked} setPicked={setPicked} empty={t("dr.noLots")} />
        </fieldset>
        <div className="ml-fields">
          <label className="ml-field">{t("dr.unit")}<select>{dryers.map((d) => <option key={d}>{d}</option>)}</select></label>
          <label className="ml-field">{t("dr.start")}<input type="datetime-local" defaultValue="2026-12-17T11:35" /></label>
          <label className="ml-field">{t("dr.end")}<input type="datetime-local" defaultValue="2026-12-17T14:05" /></label>
          <NumField label={t("dr.finalM")} value={finalM} onChange={setFinalM} unit="%" step={0.1} />
          <label className="ml-field">{t("dr.finalKg")}
            <span className="ml-input-unit"><input type="number" min="0" value={finalKg || ""} placeholder={nf(expected)} onChange={(e) => setFinalKg(Number(e.target.value) || 0)} /><i>{t("unit.kg")}</i></span>
          </label>
          <NumField label={t("dr.fuel")} value={husk} onChange={setHusk} unit={t("unit.kg")} />
        </div>
        <div className="ml-form-foot"><button type="submit" className="ml-btn" disabled>{t("dr.submit")}</button><Hint text={t("plan.nothingSaved")} /></div>
      </form>

      <aside className="ml-plan-side ml-one">
        <Card title={t("form.auto")}>
          <div className="ml-est">
            <div><span>{t("dr.in")}</span><b><Num v={inKg} unit={t("unit.kg")} /></b><small>{t("dr.atM", { m: inM.toFixed(1) })}</small></div>
            <div className="big"><span>{t("dr.shrink")}</span><b><Num v={inKg - out} unit={t("unit.kg")} /></b>
              <small>{inKg ? t("dr.shrinkPct", { pct: (((inKg - out) / inKg) * 100).toFixed(1) }) : ""}</small></div>
            {finalKg > 0 && Math.abs(extra) > inKg * 0.005 && (
              <div><small className="warn">{extra > 0 ? t("dr.extra", { kg: nf(extra) }) : t("dr.less", { kg: nf(-extra) })}</small></div>
            )}
            {toll ? <div><small>{t("dr.toll")}</small></div> : cost > 0 && (
              <div><span>{t("dr.cost")}</span><b><Num v={cost / out} unit={t("unit.mmk")} /></b>
                <small>{t("dr.costSub", { from: nf(cost / inKg) })}</small></div>
            )}
          </div>
        </Card>
        <Card title={t("form.opens")}>
          <p className="ml-lot1 k-dry"><b>DRY-{seq}</b><span>{t("lot.dry")}, {t("bay.dry")}</span></p>
        </Card>
      </aside>
    </div>
  );
}

/* ------------------------------------------------------------------ MIL -- */

type Queued = { no: string; lot: { kind: string; no: string }; stage: string };

export function MillingForm({ lots, seq, recovery, bagKg, queues }: {
  lots: PaddyLot[]; seq: string; recovery: number; bagKg: number; queues: Record<string, Queued[]>;
}) {
  const t = useTranslations("mill");
  const [picked, setPicked] = useState<string[]>(lots[0] ? [lots[0].no] : []);
  const [input, setInput] = useState(0);
  const [line, setLine] = useState("A");
  const sel = lots.filter((l) => picked.includes(l.no));
  const lotsKg = sel.reduce((s, l) => s + l.kg, 0);
  const kg = input || lotsKg;
  const rice = (kg * recovery) / 100;
  const owner = sel[0]?.owner ?? null;
  const queue = queues[line] ?? [];

  return (
    <div className="ml-plan">
      <form className="ml-form mcard" onSubmit={(e) => e.preventDefault()}>
        <fieldset className="ml-plain">
          <legend>{t("plan.source")} <Hint text={t("form.oneOwner")} /></legend>
          <LotPicker lots={lots} picked={picked} setPicked={setPicked} empty={t("plan.noSource")} />
        </fieldset>
        <div className="ml-fields">
          <label className="ml-field wide">{t("plan.input")}
            <span className="ml-input-unit"><input type="number" min="0" value={input || ""} placeholder={nf(lotsKg)} onChange={(e) => setInput(Number(e.target.value) || 0)} /><i>{t("unit.kg")}</i></span>
          </label>
          <label className="ml-field">{t("plan.line")}<select value={line} onChange={(e) => setLine(e.target.value)}><option value="A">{t("lineName", { n: "A" })}</option><option value="B">{t("lineName", { n: "B" })}</option></select></label>
          <label className="ml-field">{t("plan.shift")}<select defaultValue="Day"><option value="Day">{t("plan.day")}</option><option value="Night">{t("plan.night")}</option></select></label>
          <label className="ml-field">{t("plan.operator")}<input defaultValue="ကိုဇော်" /></label>
          <label className="ml-field">{t("plan.start")}<input type="datetime-local" defaultValue="2026-12-18T07:00" /></label>
        </div>
        <div className="ml-form-foot"><button type="submit" className="ml-btn" disabled>{t("plan.submit")}</button><Hint text={t("plan.nothingSaved")} /></div>
      </form>

      <aside className="ml-plan-side ml-one">
        <Card title={t("form.auto")} hint={t("plan.estHint", { pct: recovery })}>
          <div className="ml-est">
            <div><span>{t("plan.input")}</span><b><Num v={kg} unit={t("unit.kg")} /></b>
              <small>{owner ? t("forCustomer", { name: owner }) : t("ownPaddy")}</small></div>
            <div className="big"><span>{t("plan.estRice")}</span><b><Num v={rice} unit={t("unit.kg")} /></b>
              <small>{t("plan.riceSub", { bags: nf(rice / bagKg), pct: recovery })}</small></div>
          </div>
        </Card>
        <Card title={t("form.opens")}>
          <ol className="ml-lots">
            <li className="k-mil"><b>MIL-{seq}</b><span>{t("lot.mil")}</span></li>
            <li className="k-fg"><b>FG-{seq}</b><span>{t("lot.fg")}</span></li>
          </ol>
        </Card>
        <Card title={queue.length ? t("plan.queue", { line: t("lineName", { n: line }) }) : t("plan.queueEmpty", { line: t("lineName", { n: line }) })}>
          {queue.length > 0 && (
            <ul className="ml-cd-batches">
              {queue.map((q) => (
                <li key={q.no}><Link href={`/production/${q.no}`} className={`k-${q.lot.kind}`}><b>{q.lot.no}</b><span /><span className="ml-cd-stage">{t(`stage.${q.stage}`)}</span><ArrowUpRight size={15} aria-hidden="true" /></Link></li>
              ))}
            </ul>
          )}
        </Card>
      </aside>
    </div>
  );
}

/* ------------------------------------------------------------------- FG -- */

const PRODUCTS = ["headA", "headB", "brokenA", "brokenB", "bran", "husk"] as const;
type Product = (typeof PRODUCTS)[number];

export function OutputForm({ varieties, customers, bagKg, toll }: {
  varieties: PaddyVariety[]; customers: Party[]; bagKg: Record<Product, number>; toll: TollRule;
}) {
  const t = useTranslations("mill");
  const stocked = varieties.filter((v) => v.onHandKg > 0);
  const [owner, setOwner] = useState<"OWN" | "CUSTOMER">(stocked.length ? "OWN" : "CUSTOMER");
  const own = owner === "OWN";
  const [varietyId, setVarietyId] = useState((stocked[0] ?? varieties[0])?.id ?? "");
  const [kg, setKg] = useState(Math.min(2000, Math.floor(stocked[0]?.onHandKg ?? 0)));
  const [customerId, setCustomerId] = useState("");
  const [tins, setTins] = useState(100);
  const [rows, setRows] = useState<Record<Product, { bags: number; loose: number }>>({
    headA: { bags: 18, loose: 20 }, headB: { bags: 2, loose: 0 }, brokenA: { bags: 3, loose: 10 },
    brokenB: { bags: 1, loose: 20 }, bran: { bags: 4, loose: 0 }, husk: { bags: 0, loose: 0 },
  });
  const [pick, setSettle] = useState<Settle>(toll.settles[0]);
  const [dried, setDried] = useState(false);
  const post = usePost();
  const choices = own ? stocked : varieties;
  const v = choices.find((x) => x.id === varietyId) ?? choices[0];

  const paddyKg = !v ? 0 : own ? kg : Math.round(tins * v.kgPerTin);
  const out = Object.fromEntries(PRODUCTS.map((p) => [p, rows[p].bags * bagKg[p] + rows[p].loose])) as Record<Product, number>;
  const head = out.headA + out.headB, broken = out.brokenA + out.brokenB, bran = out.bran, husk = out.husk;
  const loss = paddyKg - head - broken - bran - husk;
  const set = (p: Product, k: "bags" | "loose", n: number) => setRows({ ...rows, [p]: { ...rows[p], [k]: n } });
  // The owner's pick: broken rice and bran at set prices, husk at nothing; head rice carries the rest of the paddy cost.
  const credit = broken * toll.prices.broken + bran * toll.prices.bran;
  const riceCost = paddyKg * (v?.costPerKg ?? 0) - credit;
  // The mill's own fee rule (Production settings): per bag of rice, per basket of paddy or per kg, in cash or in kind.
  const settle = toll.settles.includes(pick) ? pick : toll.settles[0];
  const fee = tollFee(toll, { paddyTins: tins, headKg: head, brokenKg: broken, branKg: bran, dried });
  const pays = settle === "cash" ? fee.cash : fee[settle].pays;
  const keeps = (k: Keepable[]) => k.map((x) => t(`fee.keep.${x}`)).join(t("fee.and"));
  const tooMuch = own && v ? kg > v.onHandKg : false;
  const ready = !!v && paddyKg > 0 && head > 0 && loss >= 0 && !tooMuch && (own || !!customerId);
  const submit = () => post.run(() => own
    ? millPaddy({ key: post.key, itemId: v!.id, kg, out })
    : chargeTollFee({ key: post.key, customerId, tins, out, dried, settle }));

  return (
    <div className="ml-plan">
      <form className="ml-form mcard" onSubmit={(e) => { e.preventDefault(); if (ready) submit(); }}>
        <fieldset className="ml-choice">
          <legend>{t("plan.whose")}</legend>
          <div className="ml-switch">
            <label><input type="radio" checked={own} disabled={!stocked.length} onChange={() => setOwner("OWN")} /><b>{t("plan.own")}</b><span>{stocked.length ? t("plan.ownSub") : t("out.noStock")}</span></label>
            <label><input type="radio" checked={!own} onChange={() => setOwner("CUSTOMER")} /><b>{t("plan.cust")}</b><span>{t("plan.custSub")}</span></label>
          </div>
        </fieldset>
        {!own && <label className="ml-field">{t("plan.customer")}
          <select value={customerId} onChange={(e) => setCustomerId(e.target.value)}><option value="" disabled>{t("act.noCustomer")}</option>{customers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        </label>}
        <fieldset className="ml-choice ml-choice-sm">
          <legend>{t("plan.variety")}</legend>
          <div className="ml-switch">
            {choices.map((x) => (
              <label key={x.id}><input type="radio" checked={v?.id === x.id} onChange={() => setVarietyId(x.id)} /><b>{x.name}</b>
                <span>{own ? t("out.inStock", { kg: nf(x.onHandKg) }) : t("plan.perTin", { kg: x.kgPerTin })}</span></label>
            ))}
          </div>
        </fieldset>
        <div className="ml-fields">
          {own
            ? <NumField label={t("out.milled")} value={kg} onChange={setKg} unit={t("unit.kg")} />
            : <NumField label={t("in.tins")} value={tins} onChange={setTins} unit={t("unit.tins")} />}
        </div>
        {tooMuch && <p className="ml-err">{t("out.overStock", { kg: nf(v!.onHandKg) })}</p>}
        <table className="ml-count-grid">
          <thead><tr><th /><th>{t("out.bags")}</th><th>{t("out.loose")}</th><th>{t("unit.kg")}</th></tr></thead>
          <tbody>
            {PRODUCTS.map((p) => (
              <tr key={p}>
                <th scope="row">{t(`pname.${p}`)}{bagKg[p] > 0 && <small className="ml-bagkg">{t("out.bagOf", { kg: bagKg[p] })}</small>}</th>
                <td><input type="number" min="0" disabled={!bagKg[p]} aria-label={`${t(`pname.${p}`)}: ${t("out.bags")}`} value={rows[p].bags} onChange={(e) => set(p, "bags", Number(e.target.value) || 0)} /></td>
                <td><input type="number" min="0" aria-label={`${t(`pname.${p}`)}: ${t("out.loose")}`} value={rows[p].loose} onChange={(e) => set(p, "loose", Number(e.target.value) || 0)} /></td>
                <td className="ml-count-kg">{nf(out[p])}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {loss < 0 && <p className="ml-err">{t("act.outOverIn")}</p>}
        {!own && <>
          <fieldset className="ml-choice">
            <legend>{t("out.settle")}</legend>
            <div className="ml-switch">
              {toll.settles.includes("cash") && <label><input type="radio" checked={settle === "cash"} onChange={() => setSettle("cash")} /><b>{t("settle.cash")}</b><span>{t("settle.cashSub", { fee: nf(fee.cash) })}</span></label>}
              {toll.settles.includes("kind") && <label><input type="radio" checked={settle === "kind"} onChange={() => setSettle("kind")} /><b>{t("fee.keepsAll", { what: keeps(toll.kindKeeps) })}</b><span>{t("settle.kindSub", { v: nf(fee.kind.value) })}</span></label>}
              {toll.settles.includes("hybrid") && <label><input type="radio" checked={settle === "hybrid"} onChange={() => setSettle("hybrid")} /><b>{t("fee.keepsPart", { what: keeps(toll.hybridKeeps) })}</b><span>{t("settle.hybridSub", { v: nf(fee.hybrid.value), fee: nf(fee.hybrid.pays) })}</span></label>}
            </div>
          </fieldset>
          {toll.dryingFee > 0 && <label className="ml-check"><input type="checkbox" checked={dried} onChange={(e) => setDried(e.target.checked)} /> {t("fee.dried")}</label>}
        </>}
        <div className="ml-form-foot">
          <button type="submit" className="ml-btn" disabled={!ready || post.pending}>{own ? t("out.submit") : t("out.charge")}</button>
          <PostStatus post={post} />
        </div>
      </form>

      <aside className="ml-plan-side ml-one">
        <Card title={t("form.auto")}>
          <div className="ml-est">
            <div className="big"><span>{t("out.yield")}</span><b><Num v={paddyKg ? (head / paddyKg) * 100 : 0} d={1} unit="%" /></b>
              <small>{t("out.of", { head: nf(head), kg: nf(paddyKg) })}</small></div>
            <div><span>{husk ? t("out.loss") : t("out.lossHusk")}</span><b className={husk && loss / paddyKg > 0.03 ? "warn" : ""}><Num v={loss} unit={t("unit.kg")} /></b>
              <small>{paddyKg ? ((loss / paddyKg) * 100).toFixed(1) : 0}%{husk && loss / paddyKg > 0.03 ? `, ${t("out.lossBad")}` : ""}</small></div>
            {!own ? (
              <div><span>{t("out.fee")}</span><b><Num v={pays} unit={t("unit.mmk")} /></b>
                <small><Link href="/production/settings/fee" className="ml-rule-link">{t("in.byRule", { method: t(`fee.b.${toll.basis}`) })}</Link></small></div>
            ) : (
              <div><span>{t("out.perBag")}</span><b><Num v={head ? (riceCost / head) * (bagKg.headA || 50) : 0} unit={t("unit.mmk")} /></b>
                <small>{t("out.perBagSub", { v: nf(credit) })}</small></div>
            )}
          </div>
        </Card>
        <Card title={t("form.posts")}>
          <PostResult post={post} what={own ? t("out.postsOwn") : t("out.postsFee")} />
        </Card>
      </aside>
    </div>
  );
}

/* ------------------------------------------------------------ posting -- */

/** One posting from a floor form: a fresh key per document, so a double click posts once. */
function usePost() {
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [pending, start] = useTransition();
  const [result, setResult] = useState<MillResult | null>(null);
  const run = (call: () => Promise<MillResult>) => start(async () => {
    const r = await call();
    setResult(r);
    if ("ok" in r) setKey(crypto.randomUUID());
  });
  return { key, pending, result, run };
}
type Post = ReturnType<typeof usePost>;

function PostStatus({ post }: { post: Post }) {
  const t = useTranslations("mill");
  const r = post.result;
  return <span role="status" className={r && "error" in r ? "ml-err" : "ml-quiet"}>
    {post.pending ? t("act.posting") : r && "error" in r ? r.error : ""}
  </span>;
}

function PostResult({ post, what }: { post: Post; what: string }) {
  const t = useTranslations("mill");
  const r = post.result;
  if (r && "ok" in r) return (
    <p className="ml-lot1 k-fg"><b>{r.docNo}</b>
      <Link href={`/documents/${r.docId}`} className="ml-rule-link">{t("act.open")} <ArrowUpRight size={13} aria-hidden="true" /></Link></p>
  );
  return <p className="ml-quiet">{what}</p>;
}

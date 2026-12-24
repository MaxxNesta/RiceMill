"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ArrowUpRight, CircleAlert, X } from "lucide-react";
import { Card, Hint, Num } from "@/components/production-bits";
import { ChannelPicker } from "@/components/channel-picker";
import { notify } from "@/components/toast";
import { deduct, roundMoney, type PaddyRule } from "@/lib/paddy-rules";
import { feeParts, tollFee, type Keepable, type Settle, type TollRule } from "@/lib/toll-rules";
import {
  cancelMillBatch, chargeTollFee, finishDrying, leaveLoose, millPaddy, packRice, planMilling, receiveCustomerPaddy, receivePaddy, startDrying,
  type BatchSource, type MillResult, type MillSaved,
} from "@/lib/actions";
import type { PaddyVariety, Party } from "@/lib/paddy";
import type { Channel } from "@/lib/payment-channels";
import type { DryingRow, EmptyBag, MillingRow, PackSize, Packable, Source } from "@/lib/mill-batches";

/**
 * The stage forms staff fill in on the floor: only what a scale, a meter or a
 * count shows; the panel beside each form works out weights, yields and
 * costs. Intake and output post real documents; a customer's paddy lot, a
 * drying batch and a planned milling batch are records outside the books,
 * and the milling batch posts when its output is recorded.
 */

/** Paddy is dried to, and bought at, this moisture. */
const DRY_TO = 14;
const nf = (v: number) => Math.round(v).toLocaleString("en-US");


/** A number field with its unit inside; empty reads as 0. */
export function NumField({ label, value, onChange, unit, step = 1, wide = false }: {
  label: string; value: number; onChange: (v: number) => void; unit: string; step?: number; wide?: boolean;
}) {
  return (
    <label className={`ml-field${wide ? " wide" : ""}`}>{label}
      <span className="ml-input-unit"><input type="number" min="0" step={step} value={value || ""} placeholder="0" inputMode="decimal" onFocus={(e) => e.target.select()} onChange={(e) => onChange(Number(e.target.value) || 0)} /><i>{unit}</i></span>
    </label>
  );
}

/** A box in a count table, its unit inside: a phone has no room for the column headings. */
export const Count = ({ label, unit, value, onChange, disabled }: { label: string; unit: string; value: number; onChange: (n: number) => void; disabled?: boolean }) => (
  <span className="ml-input-unit"><input type="number" min="0" step="any" inputMode="decimal" disabled={disabled} aria-label={label} value={value || ""} placeholder="0"
    onFocus={(e) => e.target.select()} onChange={(e) => onChange(Number(e.target.value) || 0)} /><i>{unit}</i></span>
);

/** What is still to fill in, said above the button that waits for it. */
export const Miss = ({ text }: { text: string }) => (text ? <p className="ml-miss" role="status"><CircleAlert size={18} aria-hidden="true" />{text}</p> : null);

/** The questions most loads can leave as they are, folded under the ones every load must answer. */
export const Extra = ({ text, children }: { text: string; children: React.ReactNode }) => (
  <details className="ml-extra"><summary>{text}</summary><div className="ml-fields">{children}</div></details>
);

/** A dryer by its name in the reader's language; one without a name shows its code. */
export const dryerName = (t: ReturnType<typeof useTranslations>, code: string) => (t.has(`dryerName.${code}`) ? t(`dryerName.${code}`) : code);

const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * A paddy amount typed in kg or in tins (the switch beside the label), held
 * in kg, with the other unit shown under it. Never more than max: what is in
 * stock, waiting, or in the lots picked.
 */
export function PaddyQty({ label, kg, onKg, kgPerTin, max }: {
  label: string; kg: number; onKg: (kg: number) => void; kgPerTin: number; max?: number;
}) {
  const t = useTranslations("mill");
  const id = useId();
  const [unit, setUnit] = useState<"kg" | "tins">("kg");
  const per = kgPerTin > 0 ? kgPerTin : 1;
  const toShown = (k: number) => r2(unit === "kg" ? k : k / per);
  const set = (v: number) => { const k = unit === "kg" ? v : v * per; onKg(r2(max === undefined ? k : Math.min(k, max))); };
  return (
    <div className="ml-field ml-qty">
      <span className="ml-qty-head">
        <label htmlFor={id}>{label}</label>
        <span className="ml-unit-pick" role="group" aria-label={label}>
          {(["kg", "tins"] as const).map((u) => (
            <button key={u} type="button" aria-pressed={unit === u} onClick={() => setUnit(u)}>{t(`unit.${u}`)}</button>
          ))}
        </span>
      </span>
      <span className="ml-input-unit">
        <input id={id} type="number" min="0" step="any" max={max === undefined ? undefined : toShown(max)} value={toShown(kg) || ""} placeholder="0" inputMode="decimal"
          onFocus={(e) => e.target.select()} onChange={(e) => set(Number(e.target.value) || 0)} /><i>{t(`unit.${unit}`)}</i>
      </span>
      <small>{unit === "kg" ? t("qty.asTins", { n: r2(kg / per) }) : t("qty.asKg", { n: Math.round(kg).toLocaleString("en-US") })}
        {max !== undefined && <>, {t("qty.max", { n: unit === "kg" ? Math.round(max).toLocaleString("en-US") : r2(max / per), unit: t(`unit.${unit}`) })}</>}</small>
    </div>
  );
}

/* ------------------------------------------------------------ PUR / CUS -- */

export function IntakeForm({ suppliers, customers, varieties, rule, channels, owner: start = "OWN" }: {
  suppliers: Party[]; customers: Party[]; varieties: PaddyVariety[]; rule: PaddyRule; owner?: "OWN" | "CUSTOMER";
  /** How the mill can pay a supplier at the gate; none set up: on credit only. */
  channels: Channel[];
}) {
  const t = useTranslations("mill");
  const [owner, setOwner] = useState<"OWN" | "CUSTOMER">(start);
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id ?? "");
  const [customerId, setCustomerId] = useState("");
  const [varietyId, setVarietyId] = useState(varieties[0]?.id ?? "");
  const [mode, setMode] = useState<"kg" | "tins">("kg");
  const [gross, setGross] = useState(0);
  const [tare, setTare] = useState(0);
  const [tins, setTins] = useState(0);
  const [moisture, setMoisture] = useState(0);
  const [impurity, setImpurity] = useState(0);
  const [price, setPrice] = useState(0);
  const [transport, setTransport] = useState(0);
  const [unloading, setUnloading] = useState(0);
  const [bay, setBay] = useState<string | null>(null);
  const [payMode, setPayMode] = useState<"credit" | "full" | "part">("credit");
  const [part, setPart] = useState(0);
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
  const overPaid = payMode === "part" && part > owed;
  const submit = (fd: FormData) => post.run(() => own
    ? receivePaddy({ key: post.key, supplierId, itemId: v.id, mode, gross, tare, tins, moisture, impurity, price,
        pay: payMode === "credit" ? null : { full: payMode === "full", amount: part, channelId: String(fd.get("payment_channel_id") ?? ""),
          reference: String(fd.get("payment_reference") ?? ""), accountId: String(fd.get("payment_account_id") ?? "") } })
    : receiveCustomerPaddy({ key: post.key, customerId, itemId: v.id, mode, gross, tare, tins, moisture, impurity }), (no) => t("fb.received", { no, kg: nf(net) }));
  const miss = !own && !customerId ? t("act.noCustomer") : mode === "kg" && gross > 0 && tare >= gross ? t("fb.tareOver") : net <= 0 ? t("act.noWeight") : moisture <= 0 ? t("floor.miss.moisture")
    : own && owed <= 0 ? t("act.noPrice") : own && payMode === "part" && part <= 0 ? t("in.missPay") : "";
  const ready = !miss && !(own && overPaid);

  return (
    <div className="ml-plan">
      <form className="ml-form mcard" onSubmit={(e) => { e.preventDefault(); if (ready) submit(new FormData(e.currentTarget)); }}>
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
          </>}
        </div>
        {own && channels.length > 0 && <>
          <fieldset className="ml-choice ml-choice-sm">
            <legend>{t("in.pay")}</legend>
            <div className="ml-switch">
              {(["credit", "full", "part"] as const).map((k) => (
                <label key={k}><input type="radio" checked={payMode === k} onChange={() => setPayMode(k)} /><b>{t(`in.payMode.${k}`)}</b></label>
              ))}
            </div>
          </fieldset>
          {payMode !== "credit" && <div className="ml-fields ml-paid">
            {payMode === "part" && <NumField label={t("in.payNow")} value={part} onChange={setPart} unit={t("unit.mmk")} />}
            <ChannelPicker channels={channels} direction="out" label={t("in.payBy")} />
          </div>}
          {overPaid && <p className="ml-err">{t("in.payOver", { v: nf(owed) })}</p>}
        </>}
        <Extra text={own ? t("in.more") : t("in.bay")}>
          {own && <>
            <NumField label={t("in.transport")} value={transport} onChange={setTransport} unit={t("unit.mmk")} />
            <NumField label={t("in.unloading")} value={unloading} onChange={setUnloading} unit={t("unit.mmk")} />
          </>}
          <label className="ml-field">{t("in.bay")}
            <select value={bay ?? autoBay} onChange={(e) => setBay(e.target.value)}>
              {["wet", "dry", "toll"].map((b) => <option key={b} value={b}>{t(`bay.${b}`)}</option>)}
            </select>
          </label>
        </Extra>
        <Miss text={miss} />
        <div className="ml-form-foot">
          <button type="submit" className="ml-btn" aria-busy={post.pending} disabled={!ready || post.pending}>{own ? t("in.title") : t("in.custSubmit")}</button>
          <PostStatus post={post} />
        </div>
      </form>

      <aside className="ml-plan-side ml-one">
        {/* The answer first, then how it was worked out, then the fine print; what it posts set apart below. */}
        <section className="card ml-sum" aria-label={t("form.auto")}>
          <header className="ml-sum-head">
            <span>{own ? (payMode === "full" ? t("in.paysNow") : t("in.owed")) : t("in.net")}</span>
            <b className="ml-sum-total"><Num v={own ? owed : net} unit={own ? t("unit.mmk") : t("unit.kg")} /></b>
            <small>{own ? t("in.perKg", { mmk: nf(net ? owed / net : 0) }) : t("in.asTins", { n: (net / perTin).toFixed(1) })}</small>
          </header>
          <dl className="ml-sum-lines">
            <div><dt>{t("in.net")}</dt><dd>{nf(net)} {t("unit.kg")}</dd>
              <small>{t("in.asTins", { n: (net / perTin).toFixed(1) })}</small></div>
            <div className="minus"><dt>{t("in.deduct")} <Hint text={t("in.deductHint")} /></dt><dd>− {nf(wet + dirt)} {t("unit.kg")}</dd>
              <small>{t("in.deductSplit", { wet: nf(wet), dirt: nf(dirt) })}</small></div>
            <div className="total"><dt>{t("in.payable")}</dt><dd>{nf(payable)} {t("unit.kg")}</dd></div>
          </dl>
          <div className="ml-sum-notes">
            {own && transport + unloading > 0 && <small>{t("in.plusCosts", { v: nf(transport + unloading) })}</small>}
            {!own && <small>{t("in.tollNote")}</small>}
            {priceCut > 0 && <small>{t("set.priceCut", { pct: priceCut })}</small>}
            {over && <small className="ml-err">{t("set.over")}</small>}
            <small><Link href="/production/settings" className="ml-rule-link">{t("in.byRule", { method: t(`set.m.${rule.method}`) })}</Link></small>
          </div>
        </section>
        <section className="ml-posts">
          <h2>{t("form.posts")}</h2>
          <PostResult post={post} what={own ? `${t("in.posts", { kg: nf(net), mmk: nf(owed) })}${payMode === "credit" ? "" : ` ${t("in.postsPaid", { v: nf(payMode === "full" ? owed : part) })}`}` : t("in.postsCust")} />
        </section>
      </aside>
    </div>
  );
}

/* ---------------------------------------------------------- sources -- */

/** A pick of where paddy comes from: dried batches, the mill's own by variety, customer lots, each with what is free. */
type Pick = { key: string; title: string; sub: string; own: boolean; kgPerTin: number; maxKg: number; whole?: boolean };

function sourcePicks(t: ReturnType<typeof useTranslations>, sources: Source[], dried: DryingRow[] = []): Pick[] {
  return [
    ...dried.filter((d) => d.dryKg).map((d): Pick => ({ key: `dry:${d.id}`, title: d.no, own: d.own, kgPerTin: d.kgPerTin, maxKg: d.kg, whole: true,
      sub: `${d.own ? `${d.variety}, ${t("ownPaddy")}` : `${d.label}, ${d.variety}`}: ${t("src.dried", { kg: nf(d.dryKg!), m: d.moistureOut ?? 0 })}` })),
    ...sources.map((s): Pick => s.own
      ? { key: `own:${s.itemId}`, title: s.variety, own: true, kgPerTin: s.kgPerTin, maxKg: s.freeKg, sub: `${t("ownPaddy")}: ${t("src.free", { n: nf(s.freeKg) })}` }
      : { key: `lot:${s.lotId}`, title: s.lotNo, own: false, kgPerTin: s.kgPerTin, maxKg: s.freeTins * s.kgPerTin,
          sub: `${s.customer}, ${s.variety}: ${t("src.freeTins", { n: r2(s.freeTins) })}` }),
  ];
}

/** The pick as the server takes it: kg for the mill's own, tins for a customer lot, a dried batch whole. */
function sourceOf(p: Pick, kg: number): { dryingId: string } | BatchSource {
  const [kind, id] = p.key.split(":");
  if (kind === "dry") return { dryingId: id };
  return kind === "own" ? { itemId: id, kg } : { lotId: id, tins: r2(kg / p.kgPerTin) };
}

function SourcePicker({ picks, cur, onPick, legend, empty }: { picks: Pick[]; cur?: Pick; onPick: (p: Pick) => void; legend: string; empty: React.ReactNode }) {
  if (picks.length === 0) return <p className="ml-quiet">{empty}</p>;
  return (
    <fieldset className="ml-choice ml-choice-sm">
      <legend>{legend}</legend>
      <div className="ml-switch ml-col">
        {picks.map((p) => (
          <label key={p.key} className={p.key.startsWith("dry") ? "k-dry" : p.own ? "" : "k-cus"}>
            <input type="radio" checked={cur?.key === p.key} onChange={() => onPick(p)} /><b>{p.title}</b><span>{p.sub}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/* ------------------------------------------------------------------ DRY -- */

export function DryingForm({ sources, floor, dryers, now }: { sources: Source[]; floor: DryingRow[]; dryers: string[]; now: string }) {
  const t = useTranslations("mill");
  const picks = sourcePicks(t, sources);
  const [key, setKey] = useState(picks[0]?.key ?? "");
  const cur = picks.find((p) => p.key === key) ?? picks[0];
  // null: all that is free, so the amount follows the stock until someone types one.
  const [kg, setKg] = useState<number | null>(null);
  const [dryer, setDryer] = useState(dryers[0] ?? "");
  const [moisture, setMoisture] = useState(0);
  const [start, setStart] = useState(now);
  const post = usePost();
  const pick = (p: Pick) => { setKey(p.key); setKg(null); };
  const amount = cur ? Math.min(kg ?? cur.maxKg, cur.maxKg) : 0;
  const miss = !cur ? "" : amount <= 0 ? t("act.noWeight") : moisture <= 0 ? t("floor.miss.moisture") : "";
  const ready = !!cur && !miss && !!dryer && !!start;
  // Water leaves, dry matter stays: what the load should weigh once dried to the usual moisture.
  const dryOut = moisture > DRY_TO ? amount * (100 - moisture) / (100 - DRY_TO) : amount;
  const submit = () => post.run(() => startDrying({ key: post.key, source: sourceOf(cur!, amount) as BatchSource, dryer, moistureIn: moisture, startedAt: start }), () => t("fb.loaded", { kg: nf(amount), dryer: dryerName(t, dryer) }));

  return (
    <div className="ml-plan">
      <form className="ml-form mcard" onSubmit={(e) => { e.preventDefault(); if (ready) submit(); }}>
        <SourcePicker picks={picks} cur={cur} onPick={pick} legend={t("dr.source")}
          empty={<>{t("dr.noSource")} <Link href="/production/intake" className="ml-rule-link">{t("in.title")}</Link></>} />
        {cur && <div className="ml-fields">
          <PaddyQty label={t("dr.amount")} kg={amount} onKg={setKg} kgPerTin={cur.kgPerTin} max={cur.maxKg} />
          <label className="ml-field">{t("dr.unit")}<select value={dryer} onChange={(e) => setDryer(e.target.value)}>{dryers.map((d) => <option key={d} value={d}>{dryerName(t, d)}</option>)}</select></label>
          <NumField label={t("dr.moistureIn")} value={moisture} onChange={setMoisture} unit="%" step={0.1} />
          <label className="ml-field">{t("dr.start")}<input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} /></label>
        </div>}
        <Miss text={miss} />
        <div className="ml-form-foot">
          <button type="submit" className="ml-btn" aria-busy={post.pending} disabled={!ready || post.pending}>{t("dr.startSubmit")}</button>
          <PostStatus post={post} />
        </div>
        <PostResult post={post} what="" href={null} />
      </form>

      <aside className="ml-plan-side ml-one">
        {cur && <section className="card ml-sum" aria-label={t("form.auto")}>
          <header className="ml-sum-head">
            <span>{t("sum.expect")} <Hint text={t("sum.expectNote")} /></span>
            <b className="ml-sum-total"><Num v={dryOut} unit={t("unit.kg")} /></b>
            <small>{t("sum.expectSub", { m: DRY_TO })}</small>
          </header>
          <dl className="ml-sum-lines">
            <div><dt>{t("dr.amount")}</dt><dd>{nf(amount)} {t("unit.kg")}</dd><small>{t("sum.at", { m: moisture })}</small></div>
            <div className="minus"><dt>{t("sum.water")}</dt><dd>− {nf(amount - dryOut)} {t("unit.kg")}</dd></div>
            <div className="total"><dt>{t("sum.expect")}</dt><dd>{nf(dryOut)} {t("unit.kg")}</dd></div>
          </dl>
        </section>}
        <Card title={t("dr.onFloor")}>
          {floor.length === 0 ? <p className="ml-quiet">{t("dr.none")}</p> : (
            <ul className="ml-floor">{floor.map((d) => <DryerRow key={d.id} d={d} now={now} />)}</ul>
          )}
        </Card>
      </aside>
    </div>
  );
}

/** Unloading a dryer: when, the final moisture and weight, the husk burnt. */
export function UnloadForm({ d, now, onDone }: { d: DryerLoad; now: string; onDone?: (no: string, said: string) => void }) {
  const t = useTranslations("mill");
  const [end, setEnd] = useState(now);
  const [m, setM] = useState(DRY_TO);
  // Water leaves, dry matter stays: the weight the moisture alone explains.
  const expected = d.kg * (100 - d.moistureIn) / (100 - m);
  // The worked-out weight stands in the box until the scale's own is typed.
  const [typed, setKg] = useState<number | null>(null);
  const [fuel, setFuel] = useState(0);
  const post = usePost(onDone, !!onDone);
  const out = typed ?? Math.min(d.kg, Math.round(expected));
  return (
    <form className="ml-floor-form" onSubmit={(e) => { e.preventDefault(); post.run(() => finishDrying({ id: d.id, endedAt: end, moistureOut: m, dryKg: out, fuelKg: fuel }), () => t("fb.unloaded", { kg: nf(out) })); }}>
      <div className="ml-fields">
        <NumField label={t("dr.finalM")} value={m} onChange={setM} unit="%" step={0.1} />
        <label className="ml-field">{t("dr.finalKg")}
          <span className="ml-input-unit"><input type="number" min="0" max={d.kg} inputMode="decimal" value={out || ""} placeholder="0"
            onFocus={(e) => e.target.select()} onChange={(e) => setKg(Math.min(d.kg, Number(e.target.value) || 0))} /><i>{t("unit.kg")}</i></span>
        </label>
      </div>
      {typed === null && <p className="ml-quiet">{t("dr.weighIt")}</p>}
      <Extra text={t("floor.moreEnd", { t: end.slice(11) })}>
        <label className="ml-field wide">{t("dr.end")}<input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
        <NumField label={t("dr.fuel")} value={fuel} onChange={setFuel} unit={t("unit.kg")} wide />
      </Extra>
      <Miss text={m <= 0 ? t("floor.miss.moisture") : out <= 0 ? t("act.noWeight") : m >= d.moistureIn ? t("fb.notDrier", { m: d.moistureIn })
        : typed !== null && Math.abs(out - expected) > expected * 0.05 ? t("fb.oddWeight", { kg: nf(expected) }) : ""} />
      <div className="ml-form-foot">
        <button type="submit" className="ml-btn" aria-busy={post.pending} disabled={post.pending || out <= 0 || m <= 0}>{t("dr.finish")}</button>
        <PostStatus post={post} />
      </div>
    </form>
  );
}
/** What unloading needs to know of a load. */
export type DryerLoad = { id: string; kg: number; moistureIn: number };

/** One load on the floor: unload it (final moisture and weight), or cancel it while nothing is milled from it. */
function DryerRow({ d, now }: { d: DryingRow; now: string }) {
  const t = useTranslations("mill");
  const what = `${d.own ? `${d.variety}, ${t("ownPaddy")}` : `${d.label}, ${d.variety}`}`;
  return (
    <li className="k-dry">
      <p className="ml-floor-head"><b>{d.no}</b><span>{what}</span>
        <CancelBatch kind="drying" id={d.id} /></p>
      <p className="ml-quiet">{nf(d.kg)} {t("unit.kg")}, {d.moistureIn}% · {t("dr.since", { dryer: dryerName(t, d.dryer), t: d.startedAt.slice(5) })}</p>
      {d.dryKg ? (
        <p className="ml-floor-done">{t("dr.driedTo", { kg: nf(d.dryKg), m: d.moistureOut ?? 0 })}
          <small>{t("dr.shrinkPct", { pct: (((d.kg - d.dryKg) / d.kg) * 100).toFixed(1) })}</small>
          <Link href="/production/new" className="ml-rule-link">{t("plan.title")}</Link></p>
      ) : <UnloadForm d={d} now={now} />}
    </li>
  );
}

/** Cancel a planned milling batch or a dryer load, by name: its paddy is free again. Asks first. */
export function CancelBatchButton({ id, kind = "milling", onDone }: { id: string; kind?: "drying" | "milling"; onDone?: (no: string, said: string) => void }) {
  const t = useTranslations("mill");
  const router = useRouter();
  const post = usePost(onDone, !!onDone);
  return (
    <button type="button" className="ml-quiet-act danger" disabled={post.pending}
      onClick={() => { if (confirm(t("act.cancelAsk"))) post.run(async () => { const r = await cancelMillBatch({ kind, id }); if ("ok" in r) router.refresh(); return r; }, (no) => t("act.cancelled", { no })); }}>
      {post.pending ? t("act.posting") : t(kind === "milling" ? "next.cancel" : "floor.cancelLoad")}
    </button>
  );
}

/** The same as a small cross, for a list row. */
function CancelBatch({ kind, id }: { kind: "drying" | "milling"; id: string }) {
  const t = useTranslations("mill");
  const post = usePost();
  return (
    <button type="button" className="ml-x" title={t("act.cancel")} aria-label={t("act.cancel")} disabled={post.pending}
      onClick={() => { if (confirm(t("act.cancelAsk"))) post.run(() => cancelMillBatch({ kind, id }), (no) => t("act.cancelled", { no })); }}>
      <X size={14} aria-hidden="true" />
    </button>
  );
}

/* ------------------------------------------------------------------ MIL -- */

export function MillingForm({ sources, dried, open, recovery, bagKg, now }: {
  sources: Source[]; dried: DryingRow[]; open: MillingRow[]; recovery: number; bagKg: number; now: string;
}) {
  const t = useTranslations("mill");
  const picks = sourcePicks(t, sources, dried);
  const [key, setKey] = useState(picks[0]?.key ?? "");
  const cur = picks.find((p) => p.key === key) ?? picks[0];
  // null: all that is free, so the amount follows the stock until someone types one.
  const [kg, setKg] = useState<number | null>(null);
  const [line, setLine] = useState("A");
  const [shift, setShift] = useState("day");
  const [operator, setOperator] = useState("");
  const [start, setStart] = useState(now);
  const post = usePost();
  const pick = (p: Pick) => { setKey(p.key); setKg(null); };
  const amount = !cur ? 0 : cur.whole ? cur.maxKg : Math.min(kg ?? cur.maxKg, cur.maxKg);
  const dryKg = cur?.whole ? dried.find((d) => `dry:${d.id}` === cur.key)?.dryKg ?? amount : amount;
  const rice = (dryKg * recovery) / 100;
  const queue = open.filter((b) => b.line === line);
  const ready = !!cur && amount > 0 && !!start;
  const submit = () => post.run(() => planMilling({ key: post.key, from: sourceOf(cur!, amount), line, shift, operator, startsAt: start }), (no) => t("fb.planned", { no, line: t("lineName", { n: line }) }));

  return (
    <div className="ml-plan">
      <form className="ml-form mcard" onSubmit={(e) => { e.preventDefault(); if (ready) submit(); }}>
        <SourcePicker picks={picks} cur={cur} onPick={pick} legend={t("plan.source")}
          empty={<>{t("plan.noSource")} <Link href="/production/intake" className="ml-rule-link">{t("in.title")}</Link></>} />
        <div className="ml-fields">
          {cur && (cur.whole
            ? <p className="ml-field wide">{t("plan.input")}<b>{t("plan.whole", { kg: nf(dryKg), wet: nf(amount) })}</b></p>
            : <PaddyQty label={t("plan.input")} kg={amount} onKg={setKg} kgPerTin={cur.kgPerTin} max={cur.maxKg} />)}
          <label className="ml-field">{t("plan.line")}<select value={line} onChange={(e) => setLine(e.target.value)}><option value="A">{t("lineName", { n: "A" })}</option><option value="B">{t("lineName", { n: "B" })}</option></select></label>
          <label className="ml-field">{t("plan.shift")}<select value={shift} onChange={(e) => setShift(e.target.value)}><option value="day">{t("plan.day")}</option><option value="night">{t("plan.night")}</option></select></label>
          <label className="ml-field">{t("plan.operator")}<input value={operator} onChange={(e) => setOperator(e.target.value)} /></label>
          <label className="ml-field">{t("plan.start")}<input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} /></label>
        </div>
        <div className="ml-form-foot">
          <button type="submit" className="ml-btn" aria-busy={post.pending} disabled={!ready || post.pending}>{t("plan.submit")}</button>
          <PostStatus post={post} />
        </div>
        <PostResult post={post} what="" href="/production/output" hrefLabel={t("out.title")} />
      </form>

      <aside className="ml-plan-side ml-one">
        <section className="card ml-sum" aria-label={t("form.auto")}>
          <header className="ml-sum-head">
            <span>{t("plan.estRice")} <Hint text={t("plan.estHint", { pct: recovery })} /></span>
            <b className="ml-sum-total"><Num v={rice} unit={t("unit.kg")} /></b>
            <small>{t("plan.riceSub", { bags: nf(rice / bagKg), kg: bagKg, pct: recovery })}</small>
          </header>
          <dl className="ml-sum-lines">
            <div><dt>{t("plan.input")}</dt><dd>{nf(dryKg)} {t("unit.kg")}</dd>
              {cur && <small>{cur.own ? t("ownPaddy") : cur.sub.split(":")[0]}</small>}</div>
            <div className="minus"><dt>{t("sum.byProducts")}</dt><dd>− {nf(dryKg - rice)} {t("unit.kg")}</dd></div>
            <div className="total"><dt>{t("plan.estRice")}</dt><dd>{nf(rice)} {t("unit.kg")}</dd></div>
          </dl>
        </section>
        <Card title={queue.length ? t("plan.queue", { line: t("lineName", { n: line }) }) : t("plan.queueEmpty", { line: t("lineName", { n: line }) })}>
          {queue.length > 0 && (
            <ul className="ml-cd-batches">
              {queue.map((b) => (
                <li key={b.id}><div className="k-mil"><b>{b.no}</b><span>{b.label}, {nf(b.kg)} {t("unit.kg")}</span>
                  <span className="ml-cd-stage">{b.startsAt.slice(5)} <CancelBatch kind="milling" id={b.id} /></span></div></li>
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

export function OutputForm({ open, varieties, bagKg, toll, batchNo }: {
  open: MillingRow[]; varieties: PaddyVariety[]; bagKg: Record<Product, number>; toll: TollRule;
  /** The batch to start on (its number), when opened from the batch's own page. */
  batchNo?: string;
}) {
  const t = useTranslations("mill");
  const [batchId, setBatchId] = useState((open.find((x) => x.no === batchNo) ?? open[0])?.id ?? "");
  const b = open.find((x) => x.id === batchId) ?? open[0];
  const [rows, setRows] = useState<Record<Product, { bags: number; loose: number }>>({
    headA: { bags: 0, loose: 0 }, headB: { bags: 0, loose: 0 }, brokenA: { bags: 0, loose: 0 },
    brokenB: { bags: 0, loose: 0 }, bran: { bags: 0, loose: 0 }, husk: { bags: 0, loose: 0 },
  });
  const [pick, setSettle] = useState<Settle>(toll.settles[0]);
  // Opened for one batch: only that one shows until another is asked for, and saving goes back to its card.
  const [others, setOthers] = useState(!open.some((x) => x.no === batchNo));
  const router = useRouter();
  const post = usePost(() => { if (b && b.no === batchNo) router.push(`/production?open=${encodeURIComponent(b.no)}`); });
  const own = b?.own ?? true;
  // Yield on what went into the mill: the dried weight when the paddy was dried first.
  const paddyKg = b ? b.dryKg ?? b.kg : 0;
  const out = Object.fromEntries(PRODUCTS.map((p) => [p, rows[p].bags * bagKg[p] + rows[p].loose])) as Record<Product, number>;
  const head = out.headA + out.headB, broken = out.brokenA + out.brokenB, bran = out.bran, husk = out.husk;
  const loss = paddyKg - head - broken - bran - husk;
  const set = (p: Product, k: "bags" | "loose", n: number) => setRows({ ...rows, [p]: { ...rows[p], [k]: n } });
  // The owner's pick: broken rice and bran at set prices, husk at nothing; head rice carries the rest of the paddy cost.
  const credit = broken * toll.prices.broken + bran * toll.prices.bran;
  const costPerKg = varieties.find((v) => v.id === b?.itemId)?.costPerKg ?? 0;
  const riceCost = (b?.kg ?? 0) * costPerKg - credit;
  // The mill's own fee rule (Production settings): per bag of rice, per basket of paddy or per kg, in cash or in kind.
  const settle = toll.settles.includes(pick) ? pick : toll.settles[0];
  const fee = tollFee(toll, { paddyTins: b ? b.tins ?? b.kg / b.kgPerTin : 0, headKg: head, brokenKg: broken, branKg: bran, dried: !!b?.dryNo && !b?.dryBilled });
  const pays = settle === "cash" ? fee.cash : fee[settle].pays;
  // The mill's own paddy owes nobody: its fees are the batch's cost, in full.
  const parts = feeParts(fee, own ? "cash" : settle);
  const keeps = (k: Keepable[]) => k.map((x) => t(`fee.keep.${x}`)).join(t("fee.and"));
  const pct = paddyKg ? (head / paddyKg) * 100 : 0;
  const lossBad = !!husk && loss / paddyKg > 0.03;
  const ready = !!b && head > 0 && loss >= 0;
  const submit = () => post.run(() => own
    ? millPaddy({ key: post.key, batchId: b!.id, out })
    : chargeTollFee({ key: post.key, batchId: b!.id, out, settle }), () => t(own ? "fb.milledOwn" : "fb.milledCust", { kg: nf(head) }));

  // The batch just recorded drops off the list: keep its document link in view.
  if (open.length === 0) return (
    <div className="ml-form">
      <PostResult post={post} what="" />
      <p className="ml-quiet">{t("out.noBatches")} <Link href="/production/new" className="ml-rule-link">{t("plan.title")}</Link></p>
    </div>
  );
  return (
    <div className="ml-plan">
      <form className="ml-form mcard" onSubmit={(e) => { e.preventDefault(); if (ready) submit(); }}>
        <fieldset className="ml-choice ml-choice-sm">
          <legend>{t("out.batch")}</legend>
          <div className="ml-switch ml-col">
            {open.filter((x) => others || x.id === b?.id).map((x) => (
              <label key={x.id} className={x.own ? "k-mil" : "k-cus"}>
                <input type="radio" checked={b?.id === x.id} onChange={() => setBatchId(x.id)} /><b>{x.no}</b>
                <span>{x.own ? `${x.variety}, ${t("ownPaddy")}` : `${x.label}, ${x.variety}`}: {nf(x.dryKg ?? x.kg)} {t("unit.kg")}{x.tins ? ` (${r2(x.tins)} ${t("unit.tins")})` : ""}
                  , {t("lineName", { n: x.line })}{x.dryNo ? `, ${t("out.driedIn", { no: x.dryNo })}` : ""}</span>
              </label>
            ))}
          </div>
          {!others && open.length > 1 && <button type="button" className="ml-quiet-act" onClick={() => setOthers(true)}>{t("out.otherBatch")}</button>}
        </fieldset>
        <table className="ml-count-grid">
          <thead><tr><th /><th>{t("out.bags")}</th><th>{t("out.loose")}</th><th>{t("unit.kg")}</th></tr></thead>
          <tbody>
            {PRODUCTS.map((p) => (
              <tr key={p}>
                <th scope="row">{t(`pname.${p}`)}{bagKg[p] > 0 && <small className="ml-bagkg">{t("out.bagOf", { kg: bagKg[p] })}</small>}</th>
                <td><Count label={`${t(`pname.${p}`)}: ${t("out.bags")}`} unit={t("unit.bags")} value={rows[p].bags} onChange={(n) => set(p, "bags", n)} disabled={!bagKg[p]} /></td>
                <td><Count label={`${t(`pname.${p}`)}: ${t("out.loose")}`} unit={t("unit.kg")} value={rows[p].loose} onChange={(n) => set(p, "loose", n)} /></td>
                <td className="ml-count-kg">{nf(out[p])}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {loss < 0 && <p className="ml-err">{t("act.outOverIn")}</p>}
        {!own && (
          <fieldset className="ml-choice ml-settle">
            <legend>{t("out.settle")}</legend>
            <div className="ml-switch">
              {toll.settles.includes("cash") && <label><input type="radio" checked={settle === "cash"} onChange={() => setSettle("cash")} /><b>{t("settle.cash")}</b><span>{t("settle.cashSub", { fee: nf(fee.cash) })}</span></label>}
              {toll.settles.includes("kind") && <label><input type="radio" checked={settle === "kind"} onChange={() => setSettle("kind")} /><b>{t("fee.keepsAll", { what: keeps(toll.kindKeeps) })}</b><span>{t("settle.kindSub", { v: nf(fee.kind.value) })}</span></label>}
              {toll.settles.includes("hybrid") && <label><input type="radio" checked={settle === "hybrid"} onChange={() => setSettle("hybrid")} /><b>{t("fee.keepsPart", { what: keeps(toll.hybridKeeps) })}</b><span>{t("settle.hybridSub", { v: nf(fee.hybrid.value), fee: nf(fee.hybrid.pays) })}</span></label>}
            </div>
          </fieldset>
        )}
        <Miss text={head <= 0 ? t("act.noRice") : pct > 75 ? t("fb.oddYield", { pct: pct.toFixed(0) }) : ""} />
        <div className="ml-form-foot">
          <button type="submit" className="ml-btn" aria-busy={post.pending} disabled={!ready || post.pending}>{own ? t("out.submit") : t("out.charge")}</button>
          <PostStatus post={post} />
        </div>
      </form>

      <aside className="ml-plan-side ml-one">
        <section className="card ml-sum" aria-label={t("form.auto")}>
          <header className="ml-sum-head">
            <span>{own ? t("out.yield") : t("out.fee")}</span>
            <b className="ml-sum-total">{own ? <Num v={pct} d={1} unit="%" /> : <Num v={pays} unit={t("unit.mmk")} />}</b>
            <small>{own ? t("out.of", { head: nf(head), kg: nf(paddyKg) }) : t("sum.yieldIs", { pct: pct.toFixed(1) })}</small>
          </header>
          <dl className="ml-sum-lines">
            <div><dt>{t("plan.input")}</dt><dd>{nf(paddyKg)} {t("unit.kg")}</dd></div>
            {([["head", head], ["broken", broken], ["bran", bran], ["husk", husk]] as const).filter(([, v]) => v > 0).map(([k, v]) => (
              <div key={k}><dt>{t(`sum.${k}`)}</dt><dd>− {nf(v)} {t("unit.kg")}</dd></div>))}
            <div className={`total${lossBad ? " warn" : ""}`}><dt>{husk ? t("out.loss") : t("out.lossHusk")}</dt><dd>{nf(loss)} {t("unit.kg")}</dd>
              <small>{paddyKg ? ((loss / paddyKg) * 100).toFixed(1) : 0}%{lossBad ? `, ${t("out.lossBad")}` : ""}</small></div>
          </dl>
          <div className="ml-sum-notes">
            {own && <small>{t("out.perBag")}: <b>{nf(head ? (riceCost / head) * (bagKg.headA || 48) : 0)} {t("unit.mmk")}</b>, {t("out.perBagSub", { v: nf(credit) })}</small>}
            {(["milling", "drying", "labour"] as const).filter((k) => parts[k] > 0).map((k) => <small key={k}>{t(`fee.line.${k}`)}: <b>{nf(parts[k])} {t("unit.mmk")}</b></small>)}
            {own && <small>{t("out.ownFees")}</small>}
            <small><Link href="/production/settings/fee" className="ml-rule-link">{t("in.byRule", { method: t(`fee.b.${toll.basis}`) })}</Link></small>
          </div>
        </section>
        <section className="ml-posts">
          <h2>{t("form.posts")}</h2>
          <PostResult post={post} what={own ? t("out.postsOwn") : t("out.postsFee")} />
        </section>
      </aside>
    </div>
  );
}

/* ------------------------------------------------------------------- FG -- */

/**
 * The biggest bag the loose rice still fills, so what is left of a batch does
 * not start on a bag it cannot fill; less than any bag goes into the smallest.
 */
export const fitting = (sizes: PackSize[], looseKg: number) => sizes.find((z) => z.kg <= looseKg + 1e-9) ?? sizes[sizes.length - 1];

/** Less loose than one bag of the size holds: it goes into one bag, part filled (rm0010). */
export const partOfBag = (looseKg: number, size: PackSize | undefined, max: number) => (size && max === 0 && looseKg > 0.005 ? r2(looseKg) : null);

/** Why packing cannot go ahead, said where the button is: the empty bags have run out. A part-filled bag says so. */
export function PackBlock({ n, bag, part, size }: { n: number; bag?: EmptyBag; part?: number | null; size?: PackSize }) {
  const t = useTranslations("mill");
  if (bag && (n > bag.onHand || bag.onHand < 1)) return (
    <p className="ml-err">{t("pk.shortBags", { n: nf(bag.onHand) })} <Link href="/purchases/new" className="ml-rule-link">{t("pk.buyBags")}</Link></p>);
  if (part && size) return <p className="ml-quiet">{t("pk.partNote", { kg: part.toLocaleString("en-US"), size: size.name })}</p>;
  return null;
}

/** The other way to finish a product: what it still has loose is not bagged, and stays in stock to sell by the kg. */
export function LeaveLoose({ batchId, itemId, name, kg, onDone }: { batchId: string; itemId: string; name: string; kg: number; onDone?: (no: string, said: string) => void }) {
  const t = useTranslations("mill");
  const post = usePost(onDone);
  return (
    <p className="ml-quiet">
      <button type="button" className="ml-quiet-act" disabled={post.pending} aria-busy={post.pending}
        onClick={() => post.run(() => leaveLoose({ batchId, itemId }), () => t("fb.leftLoose", { name, kg: r2(kg).toLocaleString("en-US") }))}>
        {t("pk.leaveLoose", { name, kg: r2(kg).toLocaleString("en-US") })}
      </button> <Hint text={t("pk.leaveHint")} />
    </p>
  );
}

/** Packing: loose rice from a milled batch into bags of one size; the empty bags' cost goes into the rice. */
export function PackingForm({ packable, sizes, bags: empties, lastBag, pick }: {
  packable: Packable[]; sizes: PackSize[]; bags: EmptyBag[]; lastBag: Record<string, string>;
  /** The milled batch to start on (its number), when opened from the batch's own page. */
  pick?: string;
}) {
  const t = useTranslations("mill");
  const picks = packable.flatMap((b) => b.items.map((i) => ({ key: `${b.batchId}:${i.itemId}`, batch: b, ...i })));
  const [key, setKey] = useState((picks.find((p) => p.batch.batchNo === pick) ?? picks[0])?.key ?? "");
  const cur = picks.find((p) => p.key === key) ?? picks[0];
  const [sizeId, setSizeId] = useState<string | null>(null);
  const size = sizes.find((z) => z.id === sizeId) ?? fitting(sizes, cur?.looseKg ?? 0);
  const [bagChoice, setBag] = useState<string | null>(null);
  const bagItemId = bagChoice === null ? (size && lastBag[size.id]) || "" : bagChoice;
  const bag = empties.find((e) => e.id === bagItemId);
  const max = cur && size ? Math.floor(cur.looseKg / size.kg + 1e-9) : 0;
  const part = partOfBag(cur?.looseKg ?? 0, size, max);
  // null: all the loose rice fills (and the empty bags allow), until someone types a number.
  const [count, setCount] = useState<number | null>(null);
  const n = part ? 1 : Math.min(count ?? (bag ? Math.min(max, Math.floor(bag.onHand)) : max), max);
  const kg = part ?? (size ? n * size.kg : 0);
  const post = usePost();
  const ready = !!cur && !!size && n > 0;
  const submit = () => post.run(() => packRice({
    key: post.key, batchId: cur!.batch.batchId, itemId: cur!.itemId, sizeId: size!.id, bags: n, bagItemId: bagItemId || null, partKg: part,
  }), (no) => part ? t("fb.packedPart", { no, kg: part.toLocaleString("en-US"), size: size!.name }) : t("fb.packed", { no, n, size: size!.name }));

  if (picks.length === 0) return (
    <div className="ml-form">
      <PostResult post={post} what="" href="/production/packing/history" hrefLabel={t("rec.packing")} />
      <p className="ml-quiet">{t("pk.nothing")} <Link href="/production/output" className="ml-rule-link">{t("out.title")}</Link></p>
    </div>
  );
  return (
    <div className="ml-plan">
      <form className="ml-form mcard" onSubmit={(e) => { e.preventDefault(); if (ready) submit(); }}>
        <fieldset className="ml-choice ml-choice-sm">
          <legend>{t("pk.rice")}</legend>
          <div className="ml-switch ml-col">
            {picks.map((p) => (
              <label key={p.key}>
                <input type="radio" checked={cur?.key === p.key} onChange={() => { setKey(p.key); setSizeId(null); setCount(null); }} /><b>{p.batch.batchNo}</b>
                <span>{t("pk.loose", { name: p.name, kg: nf(p.looseKg) })}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="ml-fields">
          <label className="ml-field">{t("pk.size")}
            <select value={size?.id ?? ""} onChange={(e) => { setSizeId(e.target.value); setBag(null); setCount(null); }}>
              {sizes.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
            </select>
          </label>
          {!part && <label className="ml-field">{t("pk.bags")}
            <span className="ml-input-unit"><input type="number" min="0" max={max} step="1" value={n || ""}
              onChange={(e) => setCount(Math.max(0, Math.floor(Number(e.target.value) || 0)))} /><i>{t("unit.bags")}</i></span>
            <small>{t("pk.max", { n: max })}</small>
          </label>}
          <label className="ml-field">{t("pk.empty")}
            <select value={bagItemId} onChange={(e) => setBag(e.target.value)}>
              <option value="">{t("pk.noEmpty")}</option>
              {empties.map((e) => <option key={e.id} value={e.id}>{t("pk.inStock", { name: e.name, n: nf(e.onHand) })}</option>)}
            </select>
          </label>
        </div>
        <PackBlock n={n} bag={bag} part={part} size={size} />
        <div className="ml-form-foot">
          <button type="submit" className="ml-btn" aria-busy={post.pending} disabled={!ready || post.pending || (!!bag && n > bag.onHand)}>{t("pk.submit")}</button>
          <PostStatus post={post} />
        </div>
        {cur && <LeaveLoose key={cur.key} batchId={cur.batch.batchId} itemId={cur.itemId} name={cur.name} kg={cur.looseKg} />}
      </form>

      <aside className="ml-plan-side ml-one">
        <section className="card ml-sum" aria-label={t("form.auto")}>
          <header className="ml-sum-head">
            <span>{t("pk.packed")}</span>
            <b className="ml-sum-total"><Num v={kg} unit={t("unit.kg")} /></b>
            <small>{t("pk.bagsOf", { n, size: size?.name ?? "" })}</small>
          </header>
          <dl className="ml-sum-lines">
            <div><dt>{t("sum.looseNow")}</dt><dd>{nf(cur?.looseKg ?? 0)} {t("unit.kg")}</dd><small>{cur?.name}</small></div>
            <div><dt>{t("pk.packed")}</dt><dd>− {nf(kg)} {t("unit.kg")}</dd></div>
            <div className="total"><dt>{t("pk.left")}</dt><dd>{nf(cur ? cur.looseKg - kg : 0)} {t("unit.kg")}</dd></div>
          </dl>
          <div className="ml-sum-notes">{bag && <small>{t("sum.emptyLeft", { name: bag.name, n: nf(bag.onHand - n) })}</small>}</div>
        </section>
        <section className="ml-posts">
          <h2>{t("form.posts")}</h2>
          <PostResult post={post} what={bagItemId ? t("pk.posts") : t("pk.postsNone")} href="/production/packing/history" hrefLabel={t("rec.packing")} />
        </section>
      </aside>
    </div>
  );
}

/* ------------------------------------------------------------ posting -- */

/**
 * One posting from a floor form: a fresh key per document, so a double click
 * posts once. It says what was saved in a toast; with `sayHere` the caller
 * shows the sentence itself, where it stays until read.
 */
export function usePost(onDone?: (no: string, said: string) => void, sayHere = false) {
  const t = useTranslations("mill"), locale = useLocale();
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [pending, start] = useTransition();
  const [result, setResult] = useState<MillResult | MillSaved | null>(null);
  // Every floor form saves through here, so each one says how it went in a toast as well as beside its button.
  const run = (call: () => Promise<MillResult | MillSaved>, ok?: (no: string) => string) => start(async () => {
    let r: MillResult | MillSaved;
    try { r = await call(); } catch { r = { error: t("act.failed") }; }
    // The books speak English when they refuse; a Burmese reader is told first that nothing was saved.
    if ("error" in r && locale === "my" && !/[\u1000-\u109F]/.test(r.error)) r = { error: t("act.refused", { why: r.error }) };
    setResult(r);
    if ("ok" in r) {
      setKey(crypto.randomUUID());
      const no = "docNo" in r ? r.docNo : r.no;
      const said = ok ? ok(no) : no ? t("act.saved", { no }) : t("act.savedPlain");
      if (!sayHere) notify("success", said, t("act.savedTitle"));
      onDone?.(no, said);
    } else notify("error", r.error);
  });
  return { key, pending, result, run };
}
type Post = ReturnType<typeof usePost>;

export function PostStatus({ post }: { post: Post }) {
  const t = useTranslations("mill");
  const r = post.result;
  return <span role="status" className={r && "error" in r ? "ml-err" : "ml-quiet"}>
    {post.pending ? t("act.posting") : r && "error" in r ? r.error : ""}
  </span>;
}

function PostResult({ post, what, href = "/production/customers", hrefLabel }: { post: Post; what: string; href?: string | null; hrefLabel?: string }) {
  const t = useTranslations("mill");
  const r = post.result;
  if (r && "docId" in r) return (
    <p className="ml-lot1 k-fg"><b>{r.docNo}</b>
      <Link href={`/documents/${r.docId}`} className="ml-rule-link">{t("act.open")} <ArrowUpRight size={13} aria-hidden="true" /></Link></p>
  );
  if (r && "no" in r) return (
    <p className="ml-lot1 k-cus"><b>{r.no}</b>
      {href && <Link href={href} className="ml-rule-link">{hrefLabel ?? t("act.seeCust")} <ArrowUpRight size={13} aria-hidden="true" /></Link>}</p>
  );
  return what ? <p className="ml-quiet">{what}</p> : null;
}

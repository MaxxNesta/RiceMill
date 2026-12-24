"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { Minus, Plus } from "lucide-react";
import { Extra, LeaveLoose, Miss, NumField, PackBlock, PaddyQty, PostStatus, dryerName, fitting, partOfBag, usePost } from "@/components/stage-forms";
import { packRice, planMilling, sellLotToMill, startDrying, type BatchSource } from "@/lib/actions";
import type { EmptyBag, PackSize } from "@/lib/mill-batches";
import type { FloorJob } from "@/lib/mill-floor";

/**
 * The short jobs as they open in the mill floor's side panel: the same
 * actions as the full forms, asked only what the card does not already know.
 */

export { UnloadForm } from "@/components/stage-forms";

type Job<K extends FloorJob["do"]> = Extract<FloorJob, { do: K }>;
type Done = (no: string, said: string) => void;
const nf = (v: number) => Math.round(v).toLocaleString("en-US");
const r2 = (v: number) => Math.round(v * 100) / 100;
const sourceOf = (j: Job<"load">, kg: number): BatchSource => (j.own ? { itemId: j.id, kg } : { lotId: j.id, tins: r2(kg / j.kgPerTin) });

/** `miss` says what is still to fill in; the button waits for it. */
function Submit({ text, off, miss = "", post }: { text: string; off: boolean; miss?: string; post: ReturnType<typeof usePost> }) {
  return <><Miss text={miss} /><div className="ml-form-foot"><button type="submit" className="ml-btn" aria-busy={post.pending} disabled={off || !!miss || post.pending}>{text}</button><PostStatus post={post} /></div></>;
}

/** One of a few, as big buttons: every choice is seen at once, no list to open. */
function Pick({ label, options, value, onPick, rows }: { rows?: boolean; label: string; options: { v: string; text: string }[]; value: string; onPick: (v: string) => void }) {
  return (
    <div className="ml-field wide" role="group" aria-label={label}><span>{label}</span>
      <span className={`mf-choice${rows ? " one" : ""}`}>{options.map((o) => <button key={o.v} type="button" aria-pressed={o.v === value} onClick={() => onPick(o.v)}>{o.text}</button>)}</span></div>
  );
}

export function LoadForm({ job, dryers, now, onDone }: { job: Job<"load">; dryers: string[]; now: string; onDone: Done }) {
  const t = useTranslations("mill");
  const [kg, setKg] = useState(job.maxKg);
  const [dryer, setDryer] = useState(dryers[0] ?? "");
  const [moisture, setMoisture] = useState(0);
  const [start, setStart] = useState(now);
  const post = usePost(onDone, true);
  return (
    <form className="ml-floor-form" onSubmit={(e) => { e.preventDefault(); post.run(() => startDrying({ key: post.key, source: sourceOf(job, kg), dryer, moistureIn: moisture, startedAt: start }), () => t("fb.loaded", { kg: nf(kg), dryer: dryerName(t, dryer) })); }}>
      <div className="ml-fields">
        <PaddyQty label={t("dr.amount")} kg={kg} onKg={setKg} kgPerTin={job.kgPerTin} max={job.maxKg} />
        <Pick label={t("dr.unit")} options={dryers.map((d) => ({ v: d, text: dryerName(t, d) }))} value={dryer} onPick={setDryer} />
        <NumField label={t("dr.moistureIn")} value={moisture} onChange={setMoisture} unit="%" step={0.1} wide />
      </div>
      <Extra text={t("floor.moreStart", { t: start.slice(11) })}>
        <label className="ml-field wide">{t("dr.start")}<input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} /></label>
      </Extra>
      <Submit text={t("dr.startSubmit")} off={!dryer || !start} miss={kg <= 0 ? t("act.noWeight") : moisture <= 0 ? t("floor.miss.moisture") : ""} post={post} />
    </form>
  );
}

/** Planning a run: a dried load goes whole; paddy straight from the store says how much. */
export function PlanForm({ from, now, onDone }: { from: Job<"plan"> | Job<"load">; now: string; onDone: Done }) {
  const t = useTranslations("mill");
  const [kg, setKg] = useState(from.do === "load" ? from.maxKg : from.kg);
  const [line, setLine] = useState("A");
  const [shift, setShift] = useState(+now.slice(11, 13) >= 6 && +now.slice(11, 13) < 18 ? "day" : "night");
  const [operator, setOperator] = useState("");
  const [start, setStart] = useState(now);
  const post = usePost(onDone, true);
  const submit = () => post.run(() => planMilling({
    key: post.key, from: from.do === "plan" ? { dryingId: from.dryingId } : sourceOf(from, kg), line, shift, operator, startsAt: start,
  }), (no) => t("fb.planned", { no, line: t("lineName", { n: line }) }));
  return (
    <form className="ml-floor-form" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <div className="ml-fields">
        {from.do === "load" && <PaddyQty label={t("plan.input")} kg={kg} onKg={setKg} kgPerTin={from.kgPerTin} max={from.maxKg} />}
        <Pick label={t("plan.line")} options={["A", "B"].map((n) => ({ v: n, text: t("lineName", { n }) }))} value={line} onPick={setLine} />
      </div>
      <Extra text={t("floor.moreMill", { t: start.slice(11) })}>
        <Pick label={t("plan.shift")} options={(["day", "night"] as const).map((k) => ({ v: k, text: t(`plan.${k}`) }))} value={shift} onPick={setShift} />
        <label className="ml-field wide">{t("plan.operator")}<input value={operator} onChange={(e) => setOperator(e.target.value)} /></label>
        <label className="ml-field wide">{t("plan.start")}<input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} /></label>
      </Extra>
      <Submit text={t("floor.job.toPlan")} off={!start} miss={kg <= 0 ? t("act.noWeight") : ""} post={post} />
    </form>
  );
}

export function PackForm({ job, sizes, bags: empties, lastBag, onDone }: {
  job: Job<"pack">; sizes: PackSize[]; bags: EmptyBag[]; lastBag: Record<string, string>; onDone: Done;
}) {
  const t = useTranslations("mill");
  const [itemId, setItemId] = useState(job.items[0]?.itemId ?? "");
  const item = job.items.find((i) => i.itemId === itemId) ?? job.items[0];
  const [sizeId, setSizeId] = useState<string | null>(null);
  const size = sizes.find((z) => z.id === sizeId) ?? fitting(sizes, item?.looseKg ?? 0);
  const [bagChoice, setBag] = useState<string | null>(null), countId = useId();
  const bagItemId = bagChoice ?? (size ? lastBag[size.id] : "") ?? "";
  const bag = empties.find((e) => e.id === bagItemId);
  const max = item && size ? Math.floor(item.looseKg / size.kg + 1e-9) : 0;
  const part = partOfBag(item?.looseKg ?? 0, size, max);
  // null: as many as the loose rice fills and the empty bags allow, until someone types a number.
  const [typed, setTyped] = useState<number | null>(null);
  const n = part ? 1 : Math.min(typed ?? (bag ? Math.min(max, Math.floor(bag.onHand)) : max), max), short = !!bag && n > bag.onHand;
  const post = usePost(onDone, true);
  if (!item || !size) return <p className="ml-quiet">{t("pk.nothing")}</p>;
  return (
    <form className="ml-floor-form" onSubmit={(e) => { e.preventDefault(); post.run(() => packRice({ key: post.key, batchId: job.batchId, itemId: item.itemId, sizeId: size.id, bags: n, bagItemId: bagItemId || null, partKg: part }),
      (no) => part ? t("fb.packedPart", { no, kg: part.toLocaleString("en-US"), size: size.name }) : t("fb.packed", { no, n, size: size.name })); }}>
      <div className="ml-fields">
        <Pick rows label={t("pk.rice")} options={job.items.map((i) => ({ v: i.itemId, text: `${i.name}: ${nf(i.looseKg)} ${t("unit.kg")}` }))} value={item.itemId}
          onPick={(v) => { setItemId(v); setSizeId(null); setTyped(null); }} />
        <Pick label={t("pk.size")} options={sizes.map((z) => ({ v: z.id, text: z.name }))} value={size.id} onPick={(v) => { setSizeId(v); setBag(null); setTyped(null); }} />
        {!part && <div className="ml-field wide"><label htmlFor={countId}>{t("floor.howMany")}</label>
          <span className="mf-count">
            <button type="button" aria-label={t("floor.less")} disabled={n <= 0} onClick={() => setTyped(n - 1)}><Minus size={22} aria-hidden="true" /></button>
            <input id={countId} type="number" inputMode="numeric" min="0" max={max} step="1" value={n || ""} onFocus={(e) => e.target.select()} onChange={(e) => setTyped(Math.max(0, Math.floor(Number(e.target.value) || 0)))} />
            <button type="button" aria-label={t("floor.moreOne")} disabled={n >= max} onClick={() => setTyped(n + 1)}><Plus size={22} aria-hidden="true" /></button>
          </span>
          <small>{t("pk.max", { n: max })}</small></div>}
        <label className="ml-field wide">{t("pk.empty")}<select value={bagItemId} onChange={(e) => setBag(e.target.value)}>
          <option value="">{t("pk.noEmpty")}</option>{empties.map((e) => <option key={e.id} value={e.id}>{t("pk.inStock", { name: e.name, n: nf(e.onHand) })}</option>)}</select></label>
      </div>
      <PackBlock n={n} bag={bag} part={part} size={size} />
      {n > 0 && !short && !part && <p className="ml-quiet">{t("floor.packNote", { kg: nf(n * size.kg), left: nf(item.looseKg - n * size.kg) })}</p>}
      <Submit text={t("pk.submit")} off={n <= 0 || short} post={post} />
      <LeaveLoose key={item.itemId} batchId={job.batchId} itemId={item.itemId} name={item.name} kg={item.looseKg} onDone={onDone} />
    </form>
  );
}

/**
 * A farmer sells the mill the paddy still waiting in their lot: how much, at
 * what price a basket. The paddy rule's deduction for the moisture and
 * impurity weighed at the gate comes off on the server, as at intake.
 */
export function SellForm({ job, onDone }: { job: Job<"load">; onDone: Done }) {
  const t = useTranslations("mill");
  const [kg, setKg] = useState(job.maxKg);
  const [price, setPrice] = useState(0);
  const tins = r2(kg / job.kgPerTin);
  const post = usePost(onDone, true);
  return (
    <form className="ml-floor-form" onSubmit={(e) => { e.preventDefault(); post.run(() => sellLotToMill({ key: post.key, lotId: job.id, tins, price }), (no) => t("fb.sold", { no, tins: tins.toLocaleString("en-US") })); }}>
      <div className="ml-fields">
        <PaddyQty label={t("sell.amount")} kg={kg} onKg={setKg} kgPerTin={job.kgPerTin} max={job.maxKg} />
        <NumField label={t("sell.price")} value={price} onChange={setPrice} unit={t("unit.mmk")} step={100} wide />
      </div>
      {price > 0 && kg > 0 && <p className="ml-quiet">{t("sell.note", { kg: nf(kg), amount: nf(tins * price) })}</p>}
      <Submit text={t("sell.submit")} off={false} miss={kg <= 0 ? t("act.noWeight") : price <= 0 ? t("sell.missPrice") : ""} post={post} />
    </form>
  );
}

"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { NumField, PackBlock, PaddyQty, PostStatus, fitting, usePost } from "@/components/stage-forms";
import { packRice, planMilling, startDrying, type BatchSource } from "@/lib/actions";
import type { EmptyBag, PackSize } from "@/lib/mill-batches";
import type { FloorJob } from "@/lib/mill-floor";

/**
 * The short jobs as they open in the mill floor's side panel: the same
 * actions as the full forms, asked only what the card does not already know.
 */

export { UnloadForm } from "@/components/stage-forms";

type Job<K extends FloorJob["do"]> = Extract<FloorJob, { do: K }>;
type Done = (no: string) => void;
const nf = (v: number) => Math.round(v).toLocaleString("en-US");
const r2 = (v: number) => Math.round(v * 100) / 100;
const sourceOf = (j: Job<"load">, kg: number): BatchSource => (j.own ? { itemId: j.id, kg } : { lotId: j.id, tins: r2(kg / j.kgPerTin) });

function Submit({ text, off, post }: { text: string; off: boolean; post: ReturnType<typeof usePost> }) {
  return <div className="ml-form-foot"><button type="submit" className="ml-btn" disabled={off || post.pending}>{text}</button><PostStatus post={post} /></div>;
}

export function LoadForm({ job, dryers, now, onDone }: { job: Job<"load">; dryers: string[]; now: string; onDone: Done }) {
  const t = useTranslations("mill");
  const [kg, setKg] = useState(job.maxKg);
  const [dryer, setDryer] = useState(dryers[0] ?? "");
  const [moisture, setMoisture] = useState(18);
  const [start, setStart] = useState(now);
  const post = usePost(onDone);
  return (
    <form className="ml-floor-form" onSubmit={(e) => { e.preventDefault(); post.run(() => startDrying({ key: post.key, source: sourceOf(job, kg), dryer, moistureIn: moisture, startedAt: start })); }}>
      <div className="ml-fields">
        <PaddyQty label={t("dr.amount")} kg={kg} onKg={setKg} kgPerTin={job.kgPerTin} max={job.maxKg} />
        <label className="ml-field">{t("dr.unit")}<select value={dryer} onChange={(e) => setDryer(e.target.value)}>{dryers.map((d) => <option key={d}>{d}</option>)}</select></label>
        <NumField label={t("dr.moistureIn")} value={moisture} onChange={setMoisture} unit="%" step={0.1} />
        <label className="ml-field">{t("dr.start")}<input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} /></label>
      </div>
      <Submit text={t("dr.startSubmit")} off={kg <= 0 || !dryer || !start} post={post} />
    </form>
  );
}

/** Planning a run: a dried load goes whole; paddy straight from the store says how much. */
export function PlanForm({ from, now, onDone }: { from: Job<"plan"> | Job<"load">; now: string; onDone: Done }) {
  const t = useTranslations("mill");
  const [kg, setKg] = useState(from.do === "load" ? from.maxKg : from.kg);
  const [line, setLine] = useState("A");
  const [shift, setShift] = useState("day");
  const [operator, setOperator] = useState("");
  const [start, setStart] = useState(now);
  const post = usePost(onDone);
  const submit = () => post.run(() => planMilling({
    key: post.key, from: from.do === "plan" ? { dryingId: from.dryingId } : sourceOf(from, kg), line, shift, operator, startsAt: start,
  }));
  return (
    <form className="ml-floor-form" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <div className="ml-fields">
        {from.do === "load" && <PaddyQty label={t("plan.input")} kg={kg} onKg={setKg} kgPerTin={from.kgPerTin} max={from.maxKg} />}
        <label className="ml-field">{t("plan.line")}<select value={line} onChange={(e) => setLine(e.target.value)}>{["A", "B"].map((n) => <option key={n} value={n}>{t("lineName", { n })}</option>)}</select></label>
        <label className="ml-field">{t("plan.shift")}<select value={shift} onChange={(e) => setShift(e.target.value)}><option value="day">{t("plan.day")}</option><option value="night">{t("plan.night")}</option></select></label>
        <label className="ml-field">{t("plan.operator")}<input value={operator} onChange={(e) => setOperator(e.target.value)} /></label>
        <label className="ml-field">{t("plan.start")}<input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} /></label>
      </div>
      <Submit text={t("floor.job.toPlan")} off={kg <= 0 || !start} post={post} />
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
  const [bagChoice, setBag] = useState<string | null>(null);
  const bagItemId = bagChoice ?? (size ? lastBag[size.id] : "") ?? "";
  const bag = empties.find((e) => e.id === bagItemId);
  const max = item && size ? Math.floor(item.looseKg / size.kg + 1e-9) : 0;
  // null: as many as the loose rice fills and the empty bags allow, until someone types a number.
  const [typed, setTyped] = useState<number | null>(null);
  const n = Math.min(typed ?? (bag ? Math.min(max, Math.floor(bag.onHand)) : max), max), short = !!bag && n > bag.onHand;
  const post = usePost(onDone);
  if (!item || !size) return <p className="ml-quiet">{t("pk.nothing")}</p>;
  return (
    <form className="ml-floor-form" onSubmit={(e) => { e.preventDefault(); post.run(() => packRice({ key: post.key, batchId: job.batchId, itemId: item.itemId, sizeId: size.id, bags: n, bagItemId: bagItemId || null })); }}>
      <div className="ml-fields">
        <label className="ml-field wide">{t("pk.rice")}<select value={item.itemId} onChange={(e) => { setItemId(e.target.value); setSizeId(null); setTyped(null); }}>
          {job.items.map((i) => <option key={i.itemId} value={i.itemId}>{t("pk.loose", { name: i.name, kg: nf(i.looseKg) })}</option>)}</select></label>
        <label className="ml-field">{t("pk.size")}<select value={size.id} onChange={(e) => { setSizeId(e.target.value); setBag(null); setTyped(null); }}>
          {sizes.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</select></label>
        <label className="ml-field">{t("pk.bags")}<input type="number" min="0" max={max} step="1" value={n || ""} onChange={(e) => setTyped(Math.max(0, Math.floor(Number(e.target.value) || 0)))} />
          <small>{t("pk.max", { n: max })}</small></label>
        <label className="ml-field wide">{t("pk.empty")}<select value={bagItemId} onChange={(e) => setBag(e.target.value)}>
          <option value="">{t("pk.noEmpty")}</option>{empties.map((e) => <option key={e.id} value={e.id}>{t("pk.inStock", { name: e.name, n: nf(e.onHand) })}</option>)}</select></label>
      </div>
      <PackBlock max={max} n={n} bag={bag} />
      {n > 0 && !short && <p className="ml-quiet">{t("floor.packNote", { kg: nf(n * size.kg), left: nf(item.looseKg - n * size.kg) })}</p>}
      <Submit text={t("pk.submit")} off={n <= 0 || short} post={post} />
    </form>
  );
}

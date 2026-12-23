"use client";

import { startTransition, useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import type { ActionResult } from "@/lib/actions";
import { FEE_BASES, KEEPABLE, SETTLES, tollError, tollFee, type Keepable, type Settle, type TollRule } from "@/lib/toll-rules";
import { Card, Hint, Num } from "@/components/production-bits";
import { NumField } from "@/components/stage-forms";

const nf = (v: number) => Math.round(v).toLocaleString("en-US");
const toggle = <T,>(xs: T[], x: T, order: readonly T[]) => (xs.includes(x) ? xs.filter((y) => y !== x) : order.filter((y) => y === x || xs.includes(y)));

/** The mill's toll milling fee, with a batch to try it on and every basis side by side. */
export function TollFeeForm({ rule: saved, action }: {
  rule: TollRule; action: (prev: unknown, fd: FormData) => Promise<ActionResult>;
}) {
  const t = useTranslations("mill");
  const [r, setR] = useState(saved);
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(action as never, null);
  const [b, setB] = useState({ paddyTins: 74, headKg: 980, brokenKg: 150, branKg: 210, dried: false });
  const set = (p: Partial<TollRule>) => setR({ ...r, ...p });
  const err = tollError(r);
  const changed = JSON.stringify(r) !== JSON.stringify(saved);
  const failed = state && "error" in state ? state.error : null, ok = !!state && "ok" in state;
  const fee = tollFee(r, b);
  const onRice = r.basis !== "paddyTin";
  const keeps = (k: Keepable[]) => k.map((x) => t(`fee.keep.${x}`)).join(t("fee.and"));

  const KeepPick = ({ field }: { field: "kindKeeps" | "hybridKeeps" }) => (
    <fieldset className="ml-choice ml-choice-sm">
      <legend>{t(`fee.${field}`)}</legend>
      <div className="ml-switch">
        {KEEPABLE.map((k) => (
          <label key={k}><input type="checkbox" checked={r[field].includes(k)} onChange={() => set({ [field]: toggle(r[field], k, KEEPABLE) })} /><b>{t(`fee.keep.${k}`)}</b></label>
        ))}
      </div>
    </fieldset>
  );

  return (
    <div className="ml-plan">
      <form className="ml-form mcard" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => formAction(fd)); }}>
        <input type="hidden" name="rule" value={JSON.stringify(r)} />
        <fieldset className="ml-choice">
          <legend>{t("fee.basis")}</legend>
          <div className="ml-switch ml-col">
            {FEE_BASES.map((k) => (
              <label key={k}><input type="radio" name="basis" checked={r.basis === k} onChange={() => set({ basis: k })} />
                <b>{t(`fee.b.${k}`)}</b><span>{t(`fee.bSub.${k}`)}</span></label>
            ))}
          </div>
        </fieldset>

        <div className="ml-fields">
          <NumField label={t(`fee.rate.${r.basis}`)} value={r.rate} onChange={(v) => set({ rate: v })} unit={t("unit.mmk")} />
          {r.basis === "riceBag" && (
            <label className="ml-field">
              <span>{t("fee.bagKg")} <Hint text={t("fee.bagKgHint")} /></span>
              <span className="ml-input-unit"><input type="number" min="10" max="100" step={0.5} value={r.bagKg} onChange={(e) => set({ bagKg: Number(e.target.value) || 0 })} /><i>{t("unit.kg")}</i></span>
            </label>
          )}
        </div>
        {onRice && (
          <fieldset className="ml-choice ml-choice-sm">
            <legend>{t("fee.counts")}</legend>
            <div className="ml-switch">
              <label><input type="radio" name="countBroken" checked={!r.countBroken} onChange={() => set({ countBroken: false })} /><b>{t("fee.riceOnly")}</b></label>
              <label><input type="radio" name="countBroken" checked={r.countBroken} onChange={() => set({ countBroken: true })} /><b>{t("fee.riceBroken")}</b></label>
            </div>
          </fieldset>
        )}

        <fieldset className="ml-choice">
          <legend>{t("fee.settles")} <Hint text={t("fee.settlesHint")} /></legend>
          <div className="ml-switch ml-col">
            {SETTLES.map((k: Settle) => (
              <label key={k}><input type="checkbox" checked={r.settles.includes(k)} onChange={() => set({ settles: toggle(r.settles, k, SETTLES) })} />
                <b>{t(`fee.s.${k}`)}</b><span>{t(`fee.sSub.${k}`)}</span></label>
            ))}
          </div>
        </fieldset>
        {r.settles.includes("kind") && <KeepPick field="kindKeeps" />}
        {r.settles.includes("hybrid") && <KeepPick field="hybridKeeps" />}
        {(r.settles.includes("kind") || r.settles.includes("hybrid")) && (
          <div className="ml-fields">
            {KEEPABLE.map((k) => (
              <NumField key={k} label={t("fee.priceOf", { what: t(`fee.keep.${k}`) })} value={r.prices[k]} onChange={(v) => set({ prices: { ...r.prices, [k]: v } })} unit={t("fee.perKg")} />
            ))}
          </div>
        )}

        <div className="ml-fields">
          <label className="ml-field">
            <span>{t("fee.dryingFee")} <Hint text={t("fee.dryingHint")} /></span>
            <span className="ml-input-unit"><input type="number" min="0" value={r.dryingFee} onChange={(e) => set({ dryingFee: Number(e.target.value) || 0 })} /><i>{t("unit.mmk")}</i></span>
          </label>
          <label className="ml-field">
            <span>{t("fee.labourFee")} <Hint text={t("fee.labourHint")} /></span>
            <span className="ml-input-unit"><input type="number" min="0" value={r.labourFee} onChange={(e) => set({ labourFee: Number(e.target.value) || 0 })} /><i>{t("unit.mmk")}</i></span>
          </label>
          <fieldset className="ml-choice ml-choice-sm">
            <legend>{t("set.roundKs")}</legend>
            <div className="ml-switch">
              {([1, 10, 100] as const).map((v) => (
                <label key={v}><input type="radio" name="roundKs" checked={r.roundKs === v} onChange={() => set({ roundKs: v })} /><b>{v} {t("unit.mmk")}</b></label>
              ))}
            </div>
          </fieldset>
        </div>

        <div className="ml-form-foot">
          <button type="submit" className="ml-btn" disabled={pending || !!err || !changed}>{t("set.save")}</button>
          <span role="status" className={err || failed ? "ml-err" : "ml-quiet"}>
            {err ? t(`fee.err.${err}`) : failed ? failed : ok && !changed ? t("fee.saved") : ""}
          </span>
        </div>
      </form>

      <aside className="ml-plan-side ml-one">
        <Card title={t("fee.try")}>
          <div className="ml-fields ml-try">
            <NumField label={t("fee.tryTins")} value={b.paddyTins} onChange={(v) => setB({ ...b, paddyTins: v })} unit={t("unit.tins")} />
            <NumField label={t("part.head")} value={b.headKg} onChange={(v) => setB({ ...b, headKg: v })} unit={t("unit.kg")} />
            <NumField label={t("part.broken")} value={b.brokenKg} onChange={(v) => setB({ ...b, brokenKg: v })} unit={t("unit.kg")} />
            <NumField label={t("part.bran")} value={b.branKg} onChange={(v) => setB({ ...b, branKg: v })} unit={t("unit.kg")} />
            {r.dryingFee > 0 && (
              <label className="ml-check"><input type="checkbox" checked={b.dried} onChange={(e) => setB({ ...b, dried: e.target.checked })} /> {t("fee.dried")}</label>
            )}
          </div>
          <div className="ml-est">
            <div className="big"><span>{t("fee.s.cash")}</span><b><Num v={fee.cash} unit={t("unit.mmk")} /></b>
              <small>{t(`fee.units.${r.basis}`, { n: r.basis === "riceBag" ? fee.units.toFixed(1) : nf(fee.units) })}</small>
              {(["milling", "drying", "labour"] as const).filter((k) => fee[k] > 0).map((k) => <small key={k}>{t(`fee.line.${k}`)}: {nf(fee[k])} {t("unit.mmk")}</small>)}</div>
          </div>
          <ul className="ml-compare">
            {r.settles.includes("kind") && <li><span>{t("fee.keepsAll", { what: keeps(r.kindKeeps) })}</span><b>{t("fee.worth", { v: nf(fee.kind.value) })}{fee.kind.pays ? `, ${t("fee.pays", { v: nf(fee.kind.pays) })}` : ""}</b></li>}
            {r.settles.includes("hybrid") && <li><span>{t("fee.keepsPart", { what: keeps(r.hybridKeeps) })}</span><b>{t("fee.pays", { v: nf(fee.hybrid.pays) })}</b></li>}
          </ul>
        </Card>
        <Card title={t("fee.same")}>
          <ul className="ml-compare">
            {(() => {
              const rice = b.headKg + (r.countBroken ? b.brokenKg : 0);
              const per = { paddyTin: b.paddyTins, riceBag: rice / r.bagKg, riceKg: rice };
              return FEE_BASES.map((k) => (
                <li key={k} className={k === r.basis ? "on" : undefined}>
                  <span>{t(`fee.b.${k}`)}</span>
                  <b>{per[k] ? nf(fee.milling / per[k]) : 0} {t("unit.mmk")}</b>
                </li>
              ));
            })()}
          </ul>
        </Card>
      </aside>
    </div>
  );
}

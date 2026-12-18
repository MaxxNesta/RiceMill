"use client";

import { startTransition, useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Plus, X } from "lucide-react";
import type { ActionResult } from "@/lib/actions";
import { BAND_METHODS, METHODS, deduct, ruleError, type Band, type BandMethod, type PaddyRule } from "@/lib/paddy-rules";
import { Card, Hint, Num } from "@/components/production-bits";
import { NumField } from "@/components/stage-forms";

const nf = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 1 });

/** The mill's moisture and impurity rule, with a truck to try it on and every method side by side. */
export function PaddyRuleForm({ rule: saved, action }: {
  rule: PaddyRule; action: (prev: unknown, fd: FormData) => Promise<ActionResult>;
}) {
  const t = useTranslations("mill");
  const [r, setR] = useState(saved);
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(action as never, null);
  const [kg, setKg] = useState(2500);
  const [moist, setMoist] = useState(17.5);
  const [imp, setImp] = useState(1);
  const set = (p: Partial<PaddyRule>) => setR({ ...r, ...p });

  const banded = (BAND_METHODS as readonly string[]).includes(r.method);
  const bm = r.method as BandMethod;
  const bands = banded ? r.bands[bm] : [];
  const setBands = (b: Band[]) => setR({ ...r, bands: { ...r.bands, [bm]: b } });
  const unit = bm === "basket" ? t("unit.lb") : "%";
  const err = ruleError(r);
  const changed = JSON.stringify(r) !== JSON.stringify(saved);
  const d = deduct(r, kg, moist, imp);
  const failed = state && "error" in state ? state.error : null, ok = !!state && "ok" in state;

  return (
    <div className="ml-plan">
      <form className="ml-form mcard" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => formAction(fd)); }}>
        <input type="hidden" name="rule" value={JSON.stringify(r)} />
        <div className="ml-fields">
          <label className="ml-field">
            <span>{t("set.target")} <Hint text={t("set.targetHint")} /></span>
            <span className="ml-input-unit"><input type="number" min="8" max="20" step={0.1} value={r.target} onChange={(e) => set({ target: Number(e.target.value) || 0 })} /><i>%</i></span>
          </label>
        </div>

        <fieldset className="ml-choice">
          <legend>{t("set.method")}</legend>
          <div className="ml-switch ml-col">
            {METHODS.map((m) => (
              <label key={m}><input type="radio" name="method" checked={r.method === m} onChange={() => set({ method: m })} />
                <b>{t(`set.m.${m}`)}</b><span>{t(`set.sub.${m}`)}</span></label>
            ))}
          </div>
        </fieldset>

        {r.method === "shrink" && <p className="ml-quiet">{t("set.shrinkNote")}</p>}
        {r.method === "perPoint" && (
          <div className="ml-fields"><NumField label={t("set.perPoint")} value={r.pctPerPoint} onChange={(v) => set({ pctPerPoint: v })} unit="%" step={0.1} /></div>
        )}
        {banded && (
          <div className="ml-bands">
            <div className="ml-band head"><span>{t("set.upTo")}</span><span>{t(`set.value.${bm}`)}</span></div>
            {bands.map((b, i) => (
              <div className="ml-band" key={i}>
                <span className="ml-band-from">{nf(i ? bands[i - 1].upTo : r.target)} –</span>
                <span className="ml-input-unit"><input type="number" step={0.1} aria-label={t("set.upTo")} value={b.upTo}
                  onChange={(e) => setBands(bands.map((x, j) => j === i ? { ...x, upTo: Number(e.target.value) || 0 } : x))} /><i>%</i></span>
                <span className="ml-input-unit"><input type="number" step={0.1} aria-label={t(`set.value.${bm}`)} value={b.v}
                  onChange={(e) => setBands(bands.map((x, j) => j === i ? { ...x, v: Number(e.target.value) || 0 } : x))} /><i>{unit}</i></span>
                <button type="button" className="ml-band-x" aria-label={t("set.removeBand")} onClick={() => setBands(bands.filter((_, j) => j !== i))}><X size={15} aria-hidden="true" /></button>
              </div>
            ))}
            <button type="button" className="ml-btn ghost ml-band-add" onClick={() => {
              const last = bands[bands.length - 1];
              setBands([...bands, { upTo: (last?.upTo ?? r.target) + 1, v: last?.v ?? (bm === "basket" ? r.stdLb : 0) }]);
            }}><Plus size={15} aria-hidden="true" /> {t("set.addBand")}</button>
            <p className="ml-quiet">{t("set.overNote")}</p>
            {bm === "basket" && <div className="ml-fields"><NumField label={t("set.stdLb")} value={r.stdLb} onChange={(v) => set({ stdLb: v })} unit={t("unit.lb")} step={0.5} /></div>}
          </div>
        )}

        <fieldset className="ml-choice ml-choice-sm">
          <legend>{t("set.impurity")}</legend>
          <div className="ml-switch">
            {(["full", "allowance", "none"] as const).map((k) => (
              <label key={k}><input type="radio" name="impurity" checked={r.impurity === k} onChange={() => set({ impurity: k })} /><b>{t(`set.imp.${k}`)}</b></label>
            ))}
          </div>
        </fieldset>
        {r.impurity === "allowance" && (
          <div className="ml-fields"><NumField label={t("set.allowance")} value={r.allowance} onChange={(v) => set({ allowance: v })} unit="%" step={0.1} /></div>
        )}

        <div className="ml-fields">
          <fieldset className="ml-choice ml-choice-sm">
            <legend>{t("set.roundKg")}</legend>
            <div className="ml-switch">
              {([1, 0.1] as const).map((v) => (
                <label key={v}><input type="radio" name="roundKg" checked={r.roundKg === v} onChange={() => set({ roundKg: v })} /><b>{v} {t("unit.kg")}</b></label>
              ))}
            </div>
          </fieldset>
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
            {err ? t(`set.err.${err}`) : failed ? failed : ok && !changed ? t("set.saved") : ""}
          </span>
        </div>
      </form>

      <aside className="ml-plan-side ml-one">
        <Card title={t("set.try")}>
          <div className="ml-fields ml-try">
            <NumField label={t("set.tryNet")} value={kg} onChange={setKg} unit={t("unit.kg")} />
            <NumField label={t("plan.moisture")} value={moist} onChange={setMoist} unit="%" step={0.1} />
            <NumField label={t("in.impurity")} value={imp} onChange={setImp} unit="%" step={0.1} />
          </div>
          <div className="ml-est">
            <div><span>{t("set.water")}</span><b className="warn"><Num v={d.waterKg} unit={t("unit.kg")} /></b>
              {d.over && <small className="ml-err">{t("set.over")}</small>}</div>
            <div><span>{t("set.dirt")}</span><b className="warn"><Num v={d.dirtKg} unit={t("unit.kg")} /></b></div>
            <div className="big"><span>{t("set.payable")}</span><b><Num v={d.payableKg} unit={t("unit.kg")} /></b>
              {d.priceCut > 0 && <small>{t("set.priceCut", { pct: nf(d.priceCut) })}</small>}</div>
          </div>
        </Card>
        <Card title={t("set.compare")}>
          <ul className="ml-compare">
            {METHODS.map((m) => {
              const x = deduct({ ...r, method: m }, kg, moist, imp);
              return (
                <li key={m} className={m === r.method ? "on" : undefined}>
                  <span>{t(`set.m.${m}`)}</span>
                  <b>{nf(x.payableKg)} {t("unit.kg")}{x.priceCut > 0 ? `, −${nf(x.priceCut)}%` : ""}</b>
                </li>
              );
            })}
          </ul>
        </Card>
      </aside>
    </div>
  );
}

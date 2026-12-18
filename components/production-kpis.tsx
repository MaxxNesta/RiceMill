"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowUpRight } from "lucide-react";
import { LineChart } from "@/components/mill-chart";
import { DayBars, type BagDay } from "@/components/day-bars";
import { Hint, spark } from "@/components/production-bits";
import { KpiBoard } from "@/components/kpi-board";

export type KpiData = {
  paddy: { tins: number; kg: number; lots: { no: string; kind: string; variety: string; tins: number; customer: string | null; href: string }[] };
  recovery: { avg7: number; target: number; series: number[]; xLabels: string[] };
  line: { kg: number; planKg: number; series: number[]; blocks: { from: string; kg: number; delta: number }[] };
  bagged: { today: number; target: number; days: BagDay[] };
};

const n0 = (v: number) => Math.round(v).toLocaleString("en-US");

/**
 * Today's four figures as tiles on the mill photo; the picked tile opens its
 * detail beside it (lots, the 30-day recovery line, the line's output, bags a
 * day). Nothing moves on its own: it changes only when someone picks a tile
 * or reads a day.
 */
export function ProductionKpis({ d }: { d: KpiData }) {
  const t = useTranslations("mill");
  const own = d.paddy.lots.filter((l) => !l.customer).reduce((s, l) => s + l.tins, 0);
  const maxLot = Math.max(...d.paddy.lots.map((l) => l.tins));
  const PANEL_paddy = <>
    <div className="pk-head">
      <h2>{t("prod.paddyToday")}</h2>
      <span className="pk-legend"><i className="own" />{t("ownPaddy")} {n0(own)} <i />{t("tab.customers")} {n0(d.paddy.tins - own)}</span>
    </div>
    <ul className="pk-lots">
      {d.paddy.lots.map((l) => (
        <li key={l.no}>
          <Link href={l.href}>
            <b className={`k-${l.kind}`}>{l.no}</b>
            <span className="pk-lot-who">{l.variety}{l.customer && `, ${l.customer}`}</span>
            <span className="pk-lot-bar"><i className={l.customer ? "" : "own"} style={{ width: `${(l.tins / maxLot) * 100}%` }} /></span>
            <span className="pk-lot-n">{n0(l.tins)} <small>{t("unit.tins")}</small></span>
          </Link>
        </li>
      ))}
    </ul>
  </>;

  const PANEL_recovery = <>
    <div className="pk-head">
      <h2>{t("prod.recovery")} <Hint text={`${t("prod.recoveryCap", { target: d.recovery.target })}. ${t("prod.dipNote")}`} /></h2>
      <Link href="#every-batch" className="pk-open" aria-label={t("prod.every")}><ArrowUpRight size={15} /></Link>
    </div>
    <div className="pk-facts">
      <p><b>{d.recovery.avg7.toFixed(1)}%</b><span>{t("prod.avg7")}</span></p>
      <p><b>{d.recovery.target}%</b><span>{t("prod.target")}</span></p>
      <p className="warn"><b>{Math.min(...d.recovery.series).toFixed(1)}%</b><span>{t("prod.lowest")}</span></p>
    </div>
    <LineChart values={d.recovery.series} target={d.recovery.target} band={[112, 119]} warnBelow={60.6} width={900} height={190}
      yTicks={[58, 60, 62, 64]} xLabels={d.recovery.xLabels}
      label={t("prod.recoveryChart", { now: d.recovery.avg7.toFixed(1), target: d.recovery.target })} />
  </>;

  const PANEL_line = <>
    <div className="pk-head">
      <h2>{t("prod.offLine")} <Hint text={t("prod.stopNote")} /></h2>
    </div>
    <ol className="ml-blocks">
      {d.line.blocks.map((b) => (
        <li key={b.from} className={b.delta < -10 ? "warn" : ""}>
          <b>{n0(b.kg)}</b><span>{t("prod.onPlan", { d: `${b.delta > 0 ? "+" : ""}${b.delta}` })}</span><time>{b.from}</time>
        </li>
      ))}
    </ol>
    <LineChart values={d.line.series} band={[26, 31]} warnBelow={80} width={900} height={170}
      yTicks={[0, 100, 200]} xLabels={["06:00", "09:00", "12:00", "15:00", "18:00", "21:00"]} label={t("prod.outputChart")} />
  </>;

  const PANEL_bagged = <div className="pk-bags"><DayBars days={d.bagged.days} target={d.bagged.target} title={t("prod.bagged")} /></div>;

  return (
    <KpiBoard label={t("prod.kpis")} initial="recovery" tiles={[
      { key: "paddy", label: t("prod.paddyToday"), big: <>{n0(d.paddy.tins)}<i>{t("unit.tins")}</i></>, sub: t("prod.lots", { kg: n0(d.paddy.kg), n: d.paddy.lots.length }),
        mini: <span className="pk-split"><i style={{ flexGrow: own }} /><i style={{ flexGrow: d.paddy.tins - own }} /></span>, panel: PANEL_paddy },
      { key: "recovery", label: t("prod.recovery"), big: <>{d.recovery.avg7.toFixed(1)}<i>%</i></>, sub: t("factory.targetPct", { n: d.recovery.target }),
        mini: <svg viewBox="0 0 120 30" preserveAspectRatio="none"><path className="ln" d={spark(d.recovery.series, 120, 30, 58, 65)} />
            <line x1="0" x2="120" y1={2 + (1 - (d.recovery.target - 58) / 7) * 26} y2={2 + (1 - (d.recovery.target - 58) / 7) * 26} className="goal" /></svg>, panel: PANEL_recovery },
      { key: "line", label: t("prod.offLine"), big: <>{n0(d.line.kg)}<i>{t("unit.kg")}</i></>, sub: t("prod.ofPlan", { pct: Math.round((d.line.kg / d.line.planKg) * 100) }),
        mini: <svg viewBox="0 0 120 30" preserveAspectRatio="none"><path className="ln soft" d={spark(d.line.series, 120, 30, 0)} /></svg>, panel: PANEL_line },
      { key: "bagged", label: t("prod.bagged"), big: <>{n0(d.bagged.today)}<i>{t("unit.bags")}</i></>, sub: t("prod.ofBags", { n: d.bagged.target }),
        mini: <span className="pk-meter"><i style={{ width: `${Math.min(100, (d.bagged.today / d.bagged.target) * 100)}%` }} /></span>, panel: PANEL_bagged },
    ]} />
  );
}

"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";

export type BagDay = { date: string; bags: number; short: string; long: string };

const n0 = (v: number) => Math.round(v).toLocaleString("en-US");

/**
 * Bags a day against the daily target, read day by day: hover or focus a day
 * to read it, click to keep it. Today (the last day) is striped, being under
 * way. Shared by the factory view and the production page. Days are named on
 * the server (the browser has no Burmese dates), see namedDays().
 */
export function DayBars({ days, target, title }: { days: BagDay[]; target: number; title: string }) {
  const t = useTranslations("mill");
  const [day, setDay] = useState(days.length - 1);
  const [hover, setHover] = useState<number | null>(null);
  const at = hover ?? day, shown = days[at];
  const top = Math.max(target * 1.12, ...days.map((d) => d.bags));

  return (
    <>
      <div className="db-head">
        <div>
          <h2>{title}</h2>
          <span>{at === days.length - 1 ? t("factory.todaySoFar") : shown.long}</span>
        </div>
        <div className="db-fig" aria-live="polite">
          <p><b>{n0(shown.bags)}</b><small>{t("unit.bags")}</small></p>
          <span>{t("factory.ofTarget", { pct: Math.round((shown.bags / target) * 100), n: target })}</span>
        </div>
      </div>
      <div className="db-bars" onPointerLeave={() => setHover(null)} style={{ ["--goal" as string]: target / top }}>
        <i className="db-goal" aria-hidden="true"><em>{t("factory.targetLine", { n: target })}</em></i>
        {days.map((d, i) => (
          <button key={d.date} type="button" aria-pressed={i === day}
            className={`${i === days.length - 1 ? "today" : ""}${i === at ? " on" : ""}`}
            aria-label={t("factory.dayBar", { date: d.long, n: d.bags })}
            onPointerEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} onClick={() => setDay(i)}>
            <i style={{ height: `${(d.bags / top) * 100}%` }} />
            <span>{d.short}</span>
          </button>
        ))}
      </div>
    </>
  );
}

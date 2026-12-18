"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";

export type BagDay = { date: string; bags: number; short: string; long: string };

const n0 = (v: number) => Math.round(v).toLocaleString("en-US");

/**
 * Bags packed a day, read day by day: hover or focus a day to read it, click
 * to keep it. Today (the last day) is under way. Days are named on the server
 * (the browser has no Burmese dates), see namedDays() in lib/factory.ts.
 */
export function DayBars({ days, title, kind = "bags" }: { days: BagDay[]; title: string;
  /** What the bars count: bags packed, or kilograms (days carry the figure in `bags` either way). */
  kind?: "bags" | "kg" }) {
  const t = useTranslations("mill");
  const [day, setDay] = useState(days.length - 1);
  const [hover, setHover] = useState<number | null>(null);
  const at = hover ?? day, shown = days[at];
  const top = Math.max(1, ...days.map((d) => d.bags));

  return (
    <>
      <div className="db-head">
        <div>
          <h2>{title}</h2>
          <span>{at === days.length - 1 ? t("factory.todaySoFar") : shown.long}</span>
        </div>
        <div className="db-fig" aria-live="polite">
          <p><b>{n0(shown.bags)}</b><small>{t(kind === "kg" ? "unit.kg" : "unit.bags")}</small></p>
        </div>
      </div>
      <div className="db-bars" onPointerLeave={() => setHover(null)}>
        {days.map((d, i) => (
          <button key={d.date} type="button" aria-pressed={i === day}
            className={`${i === days.length - 1 ? "today" : ""}${i === at ? " on" : ""}`}
            aria-label={t(kind === "kg" ? "factory.dayKg" : "factory.dayBar", { date: d.long, n: n0(d.bags) })}
            onPointerEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} onClick={() => setDay(i)}>
            <i style={{ height: `${(d.bags / top) * 100}%` }} />
            <span>{d.short}</span>
          </button>
        ))}
      </div>
    </>
  );
}

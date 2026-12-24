"use client";

import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowUpRight, Factory } from "lucide-react";
import { STEP_LANE } from "@/lib/mill-lanes";

export type BatchStep = {
  key: string;
  state: "done" | "now" | "next";
  station: string;
  events: { at: string; text: string }[];
  fact: string | null;
  /** The lot this step's process numbers the paddy or rice as. */
  lot: { kind: string; label: string; no: string } | null;
  links: { label: string; href: string }[];
};

/**
 * The batch's road through the mill. Each step opens what belongs to it:
 * what happened there, its figure, the station on the factory view and the
 * page or card that holds the rest.
 */
export function BatchSteps({ steps }: { steps: BatchStep[] }) {
  const t = useTranslations("mill");
  const [sel, setSel] = useState(steps.find((s) => s.state === "now")?.key ?? steps[0].key);
  const s = steps.find((x) => x.key === sel) ?? steps[0];
  return (
    <>
      <ol className="ml-track" aria-label={t("progress")}>
        {steps.map((st) => (
          <li key={st.key} className={`${st.state === "next" ? "" : st.state}${st.key === sel ? " sel" : ""} l-${STEP_LANE[st.key]}`}>
            <button type="button" onClick={() => setSel(st.key)} aria-pressed={st.key === sel}
              aria-current={st.state === "now" ? "step" : undefined}>
              <span className="ml-track-dot" aria-hidden="true" />{t(`track.${st.key}`)}
            </button>
          </li>
        ))}
      </ol>
      <div className="ml-step" aria-live="polite">
        <div className="ml-step-main">
          <h3>{t(`track.${s.key}`)}{s.lot && <span className={`ml-step-lot k-${s.lot.kind}`}><b>{s.lot.no}</b> {s.lot.label}</span>}</h3>
          {s.fact && <p className="ml-step-fact">{s.fact}</p>}
          {s.events.length > 0 ? (
            <ol className="ml-log">
              {s.events.map((e) => <li key={e.at + e.text}><time>{e.at}</time>{e.text}</li>)}
            </ol>
          ) : <p className="ml-quiet">{s.state === "next" ? t("step.notYet") : t("step.noEvents")}</p>}
        </div>
        <div className="ml-step-links">
          <Link href={`/?station=${s.station}`}><Factory size={14} aria-hidden="true" /> {t("step.station", { station: t(`station.${s.station}`) })}</Link>
          {s.links.map((l) => <Link key={l.href} href={l.href}>{l.label} <ArrowUpRight size={14} aria-hidden="true" /></Link>)}
        </div>
      </div>
    </>
  );
}

"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type { FactoryData } from "@/lib/factory";

type Yard = FactoryData["yard"];
type Pt = { left: number; top: number };

/** The most bags one pile draws: a pyramid seven wide. Past that, one drawn bag stands for several. */
const ROWS = [7, 6, 5, 4, 3, 2, 1];
const MAX = ROWS.reduce((a, n) => a + n, 0);

/** One rice sack. */
export function Sack({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 24" aria-hidden="true">
      <path className="sk-body" d="M5 5.5 Q10 7.5 15 5.5 L16.2 8 Q19.5 13 18.4 19.6 Q17.6 23 10 23 Q2.4 23 1.6 19.6 Q.5 13 3.8 8 Z" />
      <path className="sk-band" d="M2.6 15.4 Q10 17.4 17.4 15.4" />
      <path className="sk-fold" d="M4.2 9.2 Q10 11 15.8 9.2" />
      <path className="sk-tie" d="M6.4 2.2 L13.6 2.2 L12.6 5.8 L7.4 5.8 Z" />
    </svg>
  );
}

/** Where bag i sits in a pyramid, from the bottom row up: column and row. */
function slot(i: number) {
  let r = 0, left = i;
  while (r < ROWS.length && left >= ROWS[r]) { left -= ROWS[r]; r++; }
  return { c: left, r };
}

/**
 * A count of bags that changes with the records: new bags drop on, bags
 * that went out slide off toward the gate, then go.
 */
function usePile(n: number) {
  const [held, setHeld] = useState(n);
  const [from, setFrom] = useState(0);
  useEffect(() => {
    if (n >= held) { setFrom(held); setHeld(n); return; }
    const id = setTimeout(() => { setHeld(n); setFrom(n); }, 900);
    return () => clearTimeout(id);
  }, [n, held]);
  return { total: Math.max(n, held), from };
}

/** A bag on the photo; its drop delay is fixed when it lands, so later counts do not restart it. */
function Bag({ className, left, top, z, delay }: { className: string; left: number; top: number; z: number; delay: number }) {
  const [d] = useState(delay);
  return (
    <span className={className} style={{ left: `${left}%`, top: `${top}%`, zIndex: z, ["--d" as string]: `${d}ms` }}>
      <Sack />
    </span>
  );
}

function Pile({ at, solid, ghost, kind }: { at: Pt; solid: number; ghost: number; kind: string }) {
  const { total, from } = usePile(solid + ghost);
  return (
    <>
      {total > 0 && <span className="yd-shade" style={{ left: `${at.left + 0.4}%`, top: `${at.top}%` }} />}
      {Array.from({ length: Math.min(total, MAX) }, (_, i) => {
        const { c, r } = slot(i);
        const left = at.left + (c - 3 + r / 2) * 0.8;
        const top = at.top - r * 0.95;
        const state = i >= solid + ghost ? " out" : i >= solid ? " ghost" : "";
        return <Bag key={i} className={`yd-bag yd-${kind}${state}`} left={left} top={top} z={1 + r} delay={Math.max(0, i - from) * 45} />;
      })}
    </>
  );
}

/** The two piles in the dispatch yard, on the photo: buyers' rice (with what their orders lack) and customers'. */
export function YardPiles({ yard, buyers, customers }: { yard: Yard; buyers: Pt; customers: Pt }) {
  const bagsOf = (kg: number) => Math.round(kg / yard.bagKg);
  const deliver = bagsOf(yard.deliverKg), short = bagsOf(yard.shortKg), owed = bagsOf(yard.owedKg);
  const per = Math.max(1, Math.ceil(Math.max(deliver + short, owed) / MAX));
  const n = (bags: number) => (bags > 0 ? Math.max(1, Math.round(bags / per)) : 0);
  return (
    <div className="yd" aria-hidden="true">
      {/* The sacks' cloth: woven, lit from the upper left like the render. */}
      <svg width="0" height="0" style={{ position: "absolute" }}>
        <defs>
          <linearGradient id="yd-cloth" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#F6F1E6" /><stop offset=".55" stopColor="#E2DACB" /><stop offset="1" stopColor="#B9AF9C" />
          </linearGradient>
          <pattern id="yd-weave" width="1.6" height="1.6" patternUnits="userSpaceOnUse">
            <rect width="1.6" height="1.6" fill="url(#yd-cloth)" /><path d="M0 .8 H1.6 M.8 0 V1.6" stroke="#9E9483" strokeWidth=".18" opacity=".35" />
          </pattern>
        </defs>
      </svg>
      <Pile at={buyers} solid={n(deliver)} ghost={n(short)} kind="buy" />
      <Pile at={customers} solid={n(owed)} ghost={0} kind="cus" />
    </div>
  );
}

/** The yard read side by side when Dispatch is picked: bags to load, to hand back, and gone today. */
export function YardPanel({ yard }: { yard: Yard }) {
  const t = useTranslations("mill");
  const n0 = (v: number) => Math.round(v).toLocaleString("en-US");
  const bagsOf = (kg: number) => Math.round(kg / yard.bagKg);
  const groups = [
    { k: "buy", title: t("yard.deliver"), kg: yard.deliverKg, sub: t("yard.orders", { n: yard.orders }) },
    { k: "cus", title: t("yard.owed"), kg: yard.owedKg, sub: t("yard.owedTo", { n: yard.owedTo }) },
    { k: "out", title: t("yard.out"), kg: yard.outKg, sub: t("yard.deliveries", { n: yard.deliveries }) },
  ];
  return (
    <div className="yd-panel">
      <div className="yd-cols">
        {groups.map((g) => {
          const bags = bagsOf(g.kg);
          return (
            <div key={g.k} className={`yd-col yd-${g.k}`}>
              <span className="yd-title">{g.title}</span>
              <div className="yd-mini" aria-hidden="true">
                {Array.from({ length: Math.min(bags, 12) }, (_, i) => <Sack key={i} className="yd-bag-s" />)}
                {bags === 0 && <Sack className="yd-bag-s none" />}
              </div>
              <b>{n0(bags)}</b><small>{t("yard.bags")}</small>
              <span className="yd-sub">{t("factory.rowKg", { kg: n0(g.kg) })}<br />{g.sub}</span>
            </div>
          );
        })}
      </div>
      {yard.shortKg > 0 && <p className="fx-store-short">{t("yard.short", { bags: n0(bagsOf(yard.shortKg)), kg: n0(yard.shortKg) })}</p>}
      <p className="yd-note">{t("yard.note", { kg: yard.bagKg })}</p>
    </div>
  );
}

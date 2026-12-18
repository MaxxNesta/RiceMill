"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowUpRight, LayoutGrid, Factory, ChevronLeft, ChevronRight } from "lucide-react";
import type { FactoryLive } from "@/lib/production-preview";
import { DayBars, type BagDay } from "@/components/day-bars";

export type StationView = {
  key: string; p: [number, number, number];
  batches: { no: string; lot: { kind: string; no: string }; stage: string; variety: string; attn: boolean; customer: string | null; tins: number; kg: number; moisture: number; riceKg: number | null; recovery: number | null }[];
};
export type FactoryFigures = { review: number };

/** The render is 36 frames, one every 10° round the mill (public/factory/yard, from the owner's demo). */
const FRAMES = 36;
const mod = (i: number) => ((i % FRAMES) + FRAMES) % FRAMES;
const TILT = 0.655;

/** What each station's card offers, besides its batches. */
const ACTIONS: Record<string, [string, string][]> = {
  weigh: [["intake", "/production/intake"], ["customers", "/production/customers"]],
  paddy: [["dry", "/production/drying"], ["plan", "/production/new"]],
  dryer: [["dry", "/production/drying"], ["batches", "/production"]],
  mill: [["plan", "/production/new"], ["output", "/production/output"]],
  pack: [["output", "/production/output"], ["moves", "/inventory/movements"]],
  rice: [["stock", "/inventory"], ["sell", "/sales/new"]],
  dispatch: [["deliver", "/sales/deliver"], ["customers", "/production/customers"]],
};

type Layer = "stage" | "moisture" | "yield" | "stock";
const LAYERS: Layer[] = ["stage", "moisture", "yield", "stock"];

/** Where a building's anchor lands on the frame, in % of the image, for the angle the mill is turned to. */
export function project([x, y, z]: [number, number, number], frame: number) {
  const a = 0.38 + frame * (Math.PI / 18), s = Math.sin(a), c = Math.cos(a);
  return {
    left: 50 + ((c * x + s * y) / 132) * 100,
    top: 50 - (((c * y - s * x) * Math.sin(TILT) + (z - 3.5) * Math.cos(TILT)) / 132) * 150,
  };
}

const n0 = (v: number) => Math.round(v).toLocaleString("en-US");
const mean = (v: number[]) => v.reduce((a, x) => a + x, 0) / Math.max(1, v.length);
const calm = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A number that counts to its new value instead of jumping. */
function Tween({ v, d = 0 }: { v: number; d?: number }) {
  const [x, setX] = useState(v);
  const from = useRef(v);
  useEffect(() => {
    const a = from.current;
    if (a === v || calm()) { from.current = v; setX(v); return; }
    let raf = 0; const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / 700), y = a + (v - a) * (1 - (1 - k) ** 3);
      from.current = y; setX(y);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [v]);
  return <>{d ? x.toFixed(d) : n0(x)}</>;
}

/** A line through the values, scaled to the box. */
function line(v: number[], w: number, h: number, pad = 4) {
  const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
  return v.map((x, i) => `${i ? "L" : "M"}${((i / (v.length - 1)) * w).toFixed(1)},${(pad + (1 - (x - lo) / span) * (h - pad * 2)).toFixed(1)}`).join(" ");
}
/** An arc round (c, c) from a0 to a1 degrees, 0 = up, clockwise. */
function arc(c: number, r: number, a0: number, a1: number) {
  const pt = (a: number) => [c + r * Math.sin((a * Math.PI) / 180), c - r * Math.cos((a * Math.PI) / 180)];
  const [x0, y0] = pt(a0), [x1, y1] = pt(a1);
  return `M${x0.toFixed(2)},${y0.toFixed(2)} A${r},${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)},${y1.toFixed(2)}`;
}
/** A path as a CSS property, so the browser morphs it to the next reading (same number of points). */
const morph = (d: string) => ({ d: `path("${d}")` }) as React.CSSProperties;

/**
 * The dashboard as the mill itself: a model of the mill you can turn (drag,
 * arrow keys or the buttons), a tag on each building, and frosted cards over
 * it. The tags can show each building's stage, moisture, yield or stock; the
 * four cards at the top right move as readings come in; the bags chart reads
 * day by day. PREVIEW: sample figures, and the readings are simulated.
 */
export function FactoryView({ stations, f, live: seed, days, mill, date, station }: {
  stations: StationView[]; f: FactoryFigures; live: FactoryLive; days: BagDay[]; mill: string; date: string; station?: string;
}) {
  const t = useTranslations("mill");
  const busiest = stations.reduce((a, s) => (s.batches.some((b) => b.attn) ? s : a), stations[0]);
  const [sel, setSel] = useState(stations.some((x) => x.key === station) ? station! : busiest.key);
  const [frame, setFrame] = useState(0);
  const [layer, setLayer] = useState<Layer>("stage");
  const drag = useRef<{ x: number; from: number; moved: boolean } | null>(null);
  const s = stations.find((x) => x.key === sel) ?? stations[0];

  // Fetch the frames either side, so turning does not flash an empty stage.
  useEffect(() => {
    for (let k = -3; k <= 3; k++) { const img = new Image(); img.src = `/factory/yard/${mod(frame + k)}.webp`; }
  }, [frame]);
  const turn = (by: number) => setFrame((x) => mod(x + by));

  // Live readings. shortcut: simulated every 4 s; the real module pushes them from the scale, meters and line.
  const [lv, setLv] = useState({ tick: 0, moisture: seed.moisture, tins: seed.tins, trucks: seed.trucks, dryers: seed.dryers.map((d) => d.p), recovery: seed.recovery, flash: { m: 0, p: 0, d: 0, r: 0 } });
  useEffect(() => {
    const id = setInterval(() => setLv((o) => {
      const tick = o.tick + 1, flash = { ...o.flash };
      let { moisture, tins, trucks, recovery } = o;
      if (tick % 2 === 0) { moisture = [...moisture.slice(1), +(16.3 + (Math.random() - 0.5) * 2.6).toFixed(1)]; flash.m++; }
      if (tick % 3 === 0) { tins = [...tins.slice(1), tins[tins.length - 1] + 30 + Math.round(Math.random() * 50)]; trucks++; flash.p++; }
      if (tick % 5 === 0) { recovery = +Math.min(66, Math.max(60, recovery + (Math.random() - 0.45) * 0.3)).toFixed(1); flash.r++; }
      const dryers = o.dryers.map((p) => (p === 0 ? 0 : p + 0.006 >= 1 ? 0.02 : p + 0.006));
      if (dryers.some((p, i) => p < o.dryers[i])) flash.d++;
      return { tick, moisture, tins, trucks, dryers, recovery, flash };
    }), 4000);
    return () => clearInterval(id);
  }, []);

  const moistureNow = mean(lv.moisture);
  const running = lv.dryers.filter((p) => p > 0).length;
  const lead = lv.dryers.reduce((a, p, i) => (p > lv.dryers[a] ? i : a), 0);
  const gauge = (pct: number) => ((Math.min(70, Math.max(55, pct)) - 55) / 15) * 100;
  const short = (name: string) => name.replace(/^DRYER-0?/, "D").replace(/^SUN-A$/, "Sun");

  // What a tag says for the chosen layer; null fades the tag.
  const pinValue = (st: StationView): string | null => {
    const b = st.batches;
    if (!b.length) return null;
    if (layer === "stage") return String(b.length);
    if (layer === "moisture") return `${mean(b.map((x) => x.moisture)).toFixed(1)}%`;
    if (layer === "yield") { const r = b.filter((x) => x.recovery != null); return r.length ? `${Math.round(mean(r.map((x) => x.recovery!)))}%` : null; }
    return `${n0(b.reduce((a, x) => a + (x.riceKg ?? x.kg), 0))} ${t("unit.kg")}`;
  };

  const mix = seed.mix.slice(0, 3);
  const mixTotal = seed.mix.reduce((a, m) => a + m.tins, 0);

  return (
    <div className="fx" style={{ ["--fx-photo" as string]: `url(/factory/yard/${frame}.webp)` }}>
      <div
        className="fx-stage" tabIndex={0} role="region" aria-label={t("factory.model")}
        onKeyDown={(e) => { if (e.key === "ArrowLeft") turn(-1); if (e.key === "ArrowRight") turn(1); }}
        onPointerDown={(e) => {
          // A press on a marker is a click, never the start of a turn.
          drag.current = (e.target as HTMLElement).closest(".fx-pin") ? null : { x: e.clientX, from: frame, moved: false };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || e.buttons === 0) return;
          const dx = e.clientX - d.x;
          if (!d.moved && Math.abs(dx) < 5) return;
          if (!d.moved) { d.moved = true; e.currentTarget.setPointerCapture(e.pointerId); }
          setFrame(mod(d.from - Math.round(dx / 14)));
        }}
        onPointerUp={() => { setTimeout(() => { drag.current = null; }); }}
        onPointerCancel={() => { drag.current = null; }}
      >
        <div className="fx-terrain">
          {/* eslint-disable-next-line @next/next/no-img-element -- frames swap on drag; next/image would re-optimise each one */}
          <img src={`/factory/yard/${frame}.webp`} alt="" draggable={false} />
          {stations.map((st) => {
            const pos = project(st.p, frame);
            const val = pinValue(st);
            return (
              <button key={st.key} type="button"
                className={`fx-pin${st.key === sel ? " on" : ""}${st.batches.some((b) => b.attn) ? " attn" : ""}${val == null && layer !== "stage" ? " dim" : ""}`}
                style={{ left: `${pos.left}%`, top: `${pos.top}%` }}
                onClick={() => setSel(st.key)} aria-pressed={st.key === sel}>
                <span className="fx-label">{t(`station.${st.key}`)}{val && <b className={layer === "stage" ? undefined : "val"}>{val}</b>}</span>
                <span className="fx-dot" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </div>
      <div className="fx-shade" aria-hidden="true" />

      <header className="fx-top">
        <div className="fx-brand"><span><Factory size={16} aria-hidden="true" /></span> {mill}</div>
        <div className="fx-layers" role="group" aria-label={t("factory.layers")}>
          {LAYERS.map((k) => (
            <button key={k} type="button" aria-pressed={layer === k} onClick={() => setLayer(k)}>{t(`factory.layer.${k}`)}</button>
          ))}
        </div>
        <nav className="fx-tabs" aria-label={t("factory.view")}>
          <span className="fx-tab on"><Factory size={15} aria-hidden="true" /> {t("tab.factory")}</span>
          <Link className="fx-tab" href="/?view=basic"><LayoutGrid size={15} aria-hidden="true" /> {t("tab.basic")}</Link>
          <Link className="fx-tab" href="/production">{t("tab.production")}</Link>
          <Link className="fx-tab" href="/production/customers">{t("tab.customers")}</Link>
        </nav>
      </header>

      <div className="fx-title">
        <h1>{t("factory.overview")}</h1>
        <p>{t("factory.lead", { date })} <span className="fx-preview">{t("preview")}</span></p>
      </div>

      <button type="button" className="fx-round fx-turn-l" onClick={() => turn(-1)} aria-label={t("factory.left")} title={t("factory.drag")}><ChevronLeft size={18} /></button>
      <button type="button" className="fx-round fx-turn-r" onClick={() => turn(1)} aria-label={t("factory.right")} title={t("factory.drag")}><ChevronRight size={18} /></button>

      <aside className="fx-side">
        <section className="fx-card">
          <h2>
            <span className="fx-live"><i aria-hidden="true" />{t("factory.millToday")}</span>
            <Link href="/production" aria-label={t("factory.openProd")}><ArrowUpRight size={15} /></Link>
          </h2>
          <div className="fx-tiles">
            <div className={`fx-tile${lv.flash.m ? ` f${lv.flash.m % 2}` : ""}`}>
              <span>{t("factory.moistureIn")}</span>
              <p><b><Tween v={moistureNow} d={1} /></b><small>%</small>{moistureNow > 14 && <em className="warn">{t("factory.aboveN", { n: 14 })}</em>}</p>
              <svg viewBox="0 0 140 44" preserveAspectRatio="none" aria-hidden="true">
                <path className="area" style={morph(`${line(lv.moisture, 140, 44)} L140,44 L0,44 Z`)} />
                <path className="ln" style={morph(line(lv.moisture, 140, 44))} />
              </svg>
            </div>
            <div className={`fx-tile${lv.flash.d ? ` f${lv.flash.d % 2}` : ""}`}>
              <span>{t("factory.dryersRunning")}</span>
              <p><b><Tween v={running} /></b><small>{t("factory.ofN", { n: lv.dryers.length })}</small></p>
              <div className="fx-sticks" aria-hidden="true">
                {seed.dryers.map((d, i) => (
                  <div key={d.name} className={`${lv.dryers[i] ? "" : "idle"}${i === lead ? " lead" : ""}`}>
                    <i style={{ height: `${Math.max(6, lv.dryers[i] * 100)}%` }} /><span>{short(d.name)}</span>
                  </div>
                ))}
              </div>
              <small className="fx-tile-sub">{running ? t("factory.hoursLeft", { name: short(seed.dryers[lead].name), h: Math.max(1, Math.round((1 - lv.dryers[lead]) * seed.dryHours)) }) : t("factory.idle")}</small>
            </div>
            <div className={`fx-tile${lv.flash.p ? ` f${lv.flash.p % 2}` : ""}`}>
              <span>{t("factory.paddyIn")}</span>
              <p><b><Tween v={lv.tins[lv.tins.length - 1]} /></b><small>{t("unit.tins")}</small></p>
              <svg viewBox="0 0 140 44" preserveAspectRatio="none" aria-hidden="true">
                <path className="ln soft" style={morph(line(lv.tins, 140, 44))} />
              </svg>
              <small className="fx-tile-sub">{t("factory.trucks", { n: lv.trucks })}</small>
            </div>
            <div className={`fx-tile${lv.flash.r ? ` f${lv.flash.r % 2}` : ""}`}>
              <span>{t("factory.recovery")}</span>
              <svg className="fx-gauge" viewBox="0 0 100 74" aria-hidden="true">
                <path className="track" d={arc(50, 40, -120, 120)} />
                <path className="fill" d={arc(50, 40, -120, 120)} pathLength={100} style={{ strokeDasharray: `${gauge(lv.recovery)} 100` }} />
                <path className="mark" d={arc(50, 40, -120 + gauge(seed.target) * 2.4 - 1, -120 + gauge(seed.target) * 2.4 + 1)} />
              </svg>
              <p className="fx-gauge-n"><b><Tween v={lv.recovery} d={1} /></b><small>%</small></p>
              <small className="fx-tile-sub c">{t("factory.targetPct", { n: seed.target })}</small>
            </div>
          </div>
        </section>

        <section className="fx-card fx-zone" aria-live="polite">
          <h2>{t(`station.${s.key}`)} <span>{t("factory.batches", { n: s.batches.length })}</span></h2>
          <p className="fx-what">{t(`process.${s.key}`)}</p>
          <div className="fx-acts">
            {(ACTIONS[s.key] ?? []).map(([a, href]) => (
              <Link key={a} href={href}>{a === "customers" ? t("tab.customers") : t(`act.${a}`)} <ArrowUpRight size={14} aria-hidden="true" /></Link>
            ))}
          </div>
          {s.batches.length === 0 ? <p className="fx-empty">{t("factory.empty")}</p> : (
            <ul>
              {s.batches.map((b) => (
                <li key={b.no}>
                  <Link href={`/production/${b.no}`}>
                    <span className="fx-row1"><b className={`k-${b.lot.kind}`}>{b.lot.no}</b><span className={`fx-status${b.attn ? " attn" : ""}`}>{t(`stage.${b.stage}`)}</span></span>
                    <span className="fx-row2">{t("factory.rowOwner", { variety: b.variety, owner: b.customer ? t("forCustomer", { name: b.customer }) : t("ownPaddy") })}</span>
                    <span className="fx-row3">{b.riceKg != null ? t("factory.rowRice", { kg: n0(b.riceKg), pct: b.recovery ?? 0 }) : t("factory.rowPaddy", { tins: n0(b.tins), kg: n0(b.kg) })}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {f.review > 0 && <Link href="/production" className="fx-alert">{t("factory.review", { n: f.review })}</Link>}
        </section>
      </aside>

      <section className="fx-card fx-mix">
        <h2>{t("factory.mix")}</h2>
        <div className="fx-mix-body">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            {mix.map((m, i) => (
              <g key={m.variety} className={`r${i}`}>
                <path className="track" d={arc(60, 52 - i * 13, 0, 359.9)} />
                <path className="fill" d={arc(60, 52 - i * 13, 0, Math.max(4, (m.tins / mixTotal) * 359.9))} />
              </g>
            ))}
            <text x="60" y="63" textAnchor="middle">{n0(mixTotal)}</text>
            <text x="60" y="77" textAnchor="middle" className="u">{t("unit.tins")}</text>
          </svg>
          <ul>{mix.map((m, i) => <li key={m.variety} className={`r${i}`}><span>{m.variety}</span><b>{Math.round((m.tins / mixTotal) * 100)}%</b></li>)}</ul>
        </div>
      </section>

      <section className="fx-card fx-bags">
        <DayBars days={days} target={seed.targetBags} title={t("factory.bagged")} />
      </section>
    </div>
  );
}

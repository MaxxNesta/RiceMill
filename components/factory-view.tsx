"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowUpRight, LayoutGrid, Factory, ChevronLeft, ChevronRight } from "lucide-react";
import type { FactoryData, FxStation } from "@/lib/factory";
import { DayBars, type BagDay } from "@/components/day-bars";
import { YardPanel, YardPiles } from "@/components/dispatch-yard";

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
  pack: [["pack", "/production/packing"], ["output", "/production/output"]],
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

const DASH = "—";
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
  if (v.length === 1) v = [v[0], v[0]];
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

/** What the rice in the store is: ours to sell, ours already ordered, and customers' waiting to go back. */
function StoreSplit({ store }: { store: FactoryData["store"] }) {
  const t = useTranslations("mill");
  const parts = [["free", store.freeKg], ["ordered", store.orderedKg], ["customers", store.customersKg]] as const;
  const total = parts.reduce((a, [, kg]) => a + kg, 0);
  if (!total) return null;
  const pct = (kg: number) => Math.round((kg / total) * 100);
  return (
    <div className="fx-store">
      <p className="fx-store-total">{t("store.total", { kg: n0(total) })}</p>
      <div className="fx-store-bar" aria-hidden="true">
        {parts.map(([k, kg]) => kg > 0 && <i key={k} className={`s-${k}`} style={{ flexGrow: kg }} />)}
      </div>
      <ul>
        {parts.map(([k, kg]) => (
          <li key={k} className={`s-${k}`}><span>{t(`store.${k}`)}</span><b>{pct(kg)}%</b><small>{t("factory.rowKg", { kg: n0(kg) })}</small></li>
        ))}
      </ul>
      {store.shortKg > 0 && <p className="fx-store-short">{t("store.short", { kg: n0(store.shortKg) })}</p>}
    </div>
  );
}

/**
 * The dashboard as the mill itself: a model of the mill you can turn (drag,
 * arrow keys or the buttons), a tag on each building, and frosted cards over
 * it. The tags can show each building's stage, moisture, yield or stock; the
 * four cards at the top right move as readings come in; the bags chart reads
 * day by day. Every figure is read from the records; the page reloads them
 * every minute and the numbers count to their new values.
 */
export function FactoryView({ data, days, mill, date, station }: {
  data: FactoryData; days: BagDay[]; mill: string; date: string; station?: string;
}) {
  const t = useTranslations("mill");
  const router = useRouter();
  const stations = data.stations;
  const busiest = stations.reduce((a, s) => (s.rows.length > a.rows.length ? s : a), stations[0]);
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

  // Read the records again every minute while the page is in view.
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, 60_000);
    return () => clearInterval(id);
  }, [router]);

  const moistureNow = data.moisture.length ? mean(data.moisture) : null;
  const running = data.dryers.filter((d) => d.hours != null);
  const lead = running.reduce<(typeof running)[number] | null>((a, d) => (!a || d.hours! > a.hours! ? d : a), null);
  const gauge = (pct: number) => ((Math.min(70, Math.max(55, pct)) - 55) / 15) * 100;
  const short = (name: string) => name.replace(/^DRYER-0?/, "D").replace(/^SUN-A$/, "Sun");

  // What a tag says for the chosen layer; null fades the tag.
  const pinValue = (st: FxStation): string | null => {
    const b = st.rows;
    if (!b.length) return null;
    if (layer === "stage") return String(b.length);
    if (layer === "moisture") { const m = b.filter((x) => x.moisture != null); return m.length ? `${mean(m.map((x) => x.moisture!)).toFixed(1)}%` : null; }
    if (layer === "yield") { const r = b.filter((x) => x.recovery != null); return r.length ? `${Math.round(mean(r.map((x) => x.recovery!)))}%` : null; }
    return `${n0(b.reduce((a, x) => a + (x.riceKg ?? x.kg), 0))} ${t("unit.kg")}`;
  };

  const mix = data.mix.slice(0, 3);
  const mixTotal = data.mix.reduce((a, m) => a + m.kg, 0);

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
          {/* The dispatch yard's bags, on the ground in front of the dispatch building, turning with the mill. */}
          <YardPiles yard={data.yard} buyers={project([-9, -17, 0], frame)} customers={project([-1, -19, 0], frame)} />
          {stations.map((st) => {
            const pos = project(st.p, frame);
            const val = pinValue(st);
            return (
              <button key={st.key} type="button"
                className={`fx-pin${st.key === sel ? " on" : ""}${val == null && layer !== "stage" ? " dim" : ""}`}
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
        <p>{t("factory.lead", { date })}</p>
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
            <div className="fx-tile">
              <span>{t("factory.moistureIn")}</span>
              <p>{moistureNow == null ? <b>{DASH}</b> : <><b><Tween v={moistureNow} d={1} /></b><small>%</small></>}
                {moistureNow != null && moistureNow > 14 && <em className="warn">{t("factory.aboveN", { n: 14 })}</em>}</p>
              {data.moisture.length > 0 ? (
                <svg viewBox="0 0 140 44" preserveAspectRatio="none" aria-hidden="true">
                  <path className="area" style={morph(`${line(data.moisture, 140, 44)} L140,44 L0,44 Z`)} />
                  <path className="ln" style={morph(line(data.moisture, 140, 44))} />
                </svg>
              ) : <small className="fx-tile-sub">{t("factory.noReadings")}</small>}
            </div>
            <div className="fx-tile">
              <span>{t("factory.dryersRunning")}</span>
              <p><b><Tween v={running.length} /></b><small>{t("factory.ofN", { n: data.dryers.length })}</small></p>
              <div className="fx-sticks" aria-hidden="true">
                {data.dryers.map((d) => (
                  <div key={d.name} className={`${d.hours == null ? "idle" : ""}${d === lead ? " lead" : ""}`}>
                    {/* shortcut: the stick fills over 12 h in the dryer; use the dryer's own cycle once it is recorded. */}
                    <i style={{ height: `${d.hours == null ? 6 : Math.max(14, Math.min(100, (d.hours / 12) * 100))}%` }} /><span>{short(d.name)}</span>
                  </div>
                ))}
              </div>
              <small className="fx-tile-sub">{lead ? t("factory.hoursIn", { name: short(lead.name), h: Math.round(lead.hours!) }) : t("factory.idle")}</small>
            </div>
            <div className="fx-tile">
              <span>{t("factory.paddyIn")}</span>
              <p><b><Tween v={data.paddyKgToday} /></b><small>{t("unit.kg")}</small></p>
              <svg viewBox="0 0 140 44" preserveAspectRatio="none" aria-hidden="true">
                <path className="ln soft" style={morph(line(data.paddyDays, 140, 44))} />
              </svg>
              <small className="fx-tile-sub">{t("factory.loads", { n: data.loadsToday })}</small>
            </div>
            <div className="fx-tile">
              <span>{t("factory.recovery")}</span>
              <svg className="fx-gauge" viewBox="0 0 100 74" aria-hidden="true">
                <path className="track" d={arc(50, 40, -120, 120)} />
                <path className="fill" d={arc(50, 40, -120, 120)} pathLength={100} style={{ strokeDasharray: `${data.recovery == null ? 0 : gauge(data.recovery)} 100` }} />
                <path className="mark" d={arc(50, 40, -120 + gauge(data.target) * 2.4 - 1, -120 + gauge(data.target) * 2.4 + 1)} />
              </svg>
              <p className="fx-gauge-n">{data.recovery == null ? <b>{DASH}</b> : <><b><Tween v={data.recovery} d={1} /></b><small>%</small></>}</p>
              <small className="fx-tile-sub c">{t("factory.targetPct", { n: data.target })}</small>
            </div>
          </div>
        </section>

        <section className="fx-card fx-zone" aria-live="polite">
          <h2>{t(`station.${s.key}`)} <span>{t("factory.batches", { n: s.rows.length })}</span></h2>
          <p className="fx-what">{t(`process.${s.key}`)}</p>
          <div className="fx-acts">
            {(ACTIONS[s.key] ?? []).map(([a, href]) => (
              <Link key={a} href={href}>{a === "customers" ? t("tab.customers") : t(`act.${a}`)} <ArrowUpRight size={14} aria-hidden="true" /></Link>
            ))}
          </div>
          {s.key === "rice" && <StoreSplit store={data.store} />}
          {s.key === "dispatch" && <YardPanel yard={data.yard} />}
          {s.rows.length === 0 ? <p className="fx-empty">{t("factory.empty")}</p> : (
            <ul>
              {s.rows.map((b) => (
                <li key={b.key}>
                  <Link href={b.href}>
                    <span className="fx-row1"><b className={`k-${b.kind}`}>{b.no}</b><span className="fx-status">{t(`fx.${b.status}`)}</span></span>
                    {b.variety && <span className="fx-row2">{b.customer === undefined ? b.variety
                      : t("factory.rowOwner", { variety: b.variety, owner: b.customer ? t("forCustomer", { name: b.customer }) : t("ownPaddy") })}</span>}
                    <span className="fx-row3">{b.riceKg != null
                      ? (b.recovery != null ? t("factory.rowRice", { kg: n0(b.riceKg), pct: b.recovery }) : t("factory.rowKg", { kg: n0(b.riceKg) }))
                      : b.tins != null ? t("factory.rowPaddy", { tins: n0(b.tins), kg: n0(b.kg) }) : t("factory.rowKg", { kg: n0(b.kg) })}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </aside>

      <section className="fx-card fx-mix">
        <h2>{t("factory.mix")}</h2>
        {mixTotal === 0 ? <p className="fx-empty">{t("factory.noPaddy")}</p> : <div className="fx-mix-body">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            {mix.map((m, i) => (
              <g key={m.variety} className={`r${i}`}>
                <path className="track" d={arc(60, 52 - i * 13, 0, 359.9)} />
                <path className="fill" d={arc(60, 52 - i * 13, 0, Math.max(4, (m.kg / mixTotal) * 359.9))} />
              </g>
            ))}
            <text x="60" y="63" textAnchor="middle">{n0(mixTotal)}</text>
            <text x="60" y="77" textAnchor="middle" className="u">{t("unit.kg")}</text>
          </svg>
          <ul>{mix.map((m, i) => <li key={m.variety} className={`r${i}`}><span>{m.variety}</span><b>{Math.round((m.kg / mixTotal) * 100)}%</b></li>)}</ul>
        </div>}
      </section>

      <section className="fx-card fx-bags">
        <DayBars days={days} title={t("factory.bagged")} />
      </section>
    </div>
  );
}

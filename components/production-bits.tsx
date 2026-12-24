import Link from "next/link";
import { useTranslations } from "next-intl";
import type { Filter } from "@/components/data-table";
import type { Lane } from "@/lib/mill-lanes";
import { ArrowUpRight } from "lucide-react";

/** A big thin figure: whole part bright, decimals and unit dimmed. */
export function Num({ v, d = 0, unit }: { v: number; d?: number; unit?: string }) {
  const [whole, dec] = v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }).split(".");
  return <span className="num">{whole}{dec && <span className="num-dim">.{dec}</span>}{unit && <span className="num-unit">{unit}</span>}</span>;
}

/** A "?" that shows its explanation on hover or keyboard focus, so the screen itself keeps only the figures. */
export function Hint({ text }: { text: string }) {
  return (
    <span className="ml-hint">
      <button type="button" aria-label={text}>?</button>
      <span className="ml-hint-tip" aria-hidden="true">{text}</span>
    </span>
  );
}

/** A charcoal card; with href, the ↗ in its corner opens the detail; with hint, a ? beside the title explains it. */
export function Card({ id, title, hint, href, className = "", children }: { id?: string; title?: string; hint?: string; href?: string; className?: string; children: React.ReactNode }) {
  const t = useTranslations("mill");
  return (
    <section id={id} className={`mcard ${className}`}>
      {(title || href) && (
        <header className="mcard-head">
          {title && <h2>{title}{hint && <Hint text={hint} />}</h2>}
          {href && <Link href={href} className="mcard-open" aria-label={title ? t("open", { title }) : t("openDetails")}><ArrowUpRight size={16} aria-hidden="true" /></Link>}
        </header>
      )}
      {children}
    </section>
  );
}

/**
 * A mill screen other than the factory view: the plain ERP look (production.css,
 * end). The Production menu and the breadcrumbs carry the way between screens.
 */
export function MillPage({ lane, children }: { /** The stage this page is the form of: its button takes the stage's colour. */ lane?: Lane; children: React.ReactNode }) {
  return <div className={lane ? `ml l-${lane}` : "ml"}>{children}</div>;
}

/** A stage's history: its title and actions above one list card, as the ERP's record pages are. */
export function MillRecords({ title, hint, lead, actions, above, children }: { title: string; hint?: string;
  /** What the page is for: said in the "?" beside the title. */
  lead?: string; actions?: React.ReactNode;
  /** Figures shown between the title and the list. */
  above?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="ml">
      <header className="ml-top">
        <div><h1>{title} {(hint || lead) && <Hint text={[lead, hint].filter(Boolean).join(" ")} />}</h1></div>
        {actions && <div className="ml-acts">{actions}</div>}
      </header>
      {above}
      <section className="card">{children}</section>
    </div>
  );
}

/** A line through the values, scaled to a w × h box (for the tiles' small charts). */
export function spark(v: number[], w: number, h: number, lo = Math.min(...v), hi = Math.max(...v)) {
  const span = hi - lo || 1;
  return v.map((x, i) => `${i ? "L" : "M"}${((i / (v.length - 1)) * w).toFixed(1)},${(2 + (1 - (x - lo) / span) * (h - 4)).toFixed(1)}`).join(" ");
}

/** The two mill rules: what a farmer is paid for, and what a customer pays to mill. */
export function MillSettingsTabs({ on }: { on: "buy" | "fee" }) {
  const t = useTranslations("mill");
  return (
    <nav className="ml-subtabs" aria-label={t("fee.rules")}>
      <Link href="/production/settings" aria-current={on === "buy" ? "page" : undefined}>{t("set.title")}</Link>
      <Link href="/production/settings/fee" aria-current={on === "fee" ? "page" : undefined}>{t("fee.title")}</Link>
    </nav>
  );
}

/**
 * A half-circle gauge: one reading on a scale from lo to hi, with the goal
 * marked. `good` says which side of the goal is the good one, so the fill
 * turns to the warning colour on the other side.
 */
export function Gauge({ v, lo, hi, goal, good = "above", label }: { v: number | null; lo: number; hi: number; goal?: number; good?: "above" | "below"; label: string }) {
  const at = (x: number) => Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
  const pt = (f: number) => { const a = Math.PI * (1 - f); return [50 + 40 * Math.cos(a), 50 - 40 * Math.sin(a)]; };
  const off = v != null && goal != null && (good === "above" ? v < goal : v > goal);
  const [gx, gy] = goal != null ? pt(at(goal)) : [0, 0];
  const [ix, iy] = goal != null ? [50 + (gx - 50) * 0.78, 50 + (gy - 50) * 0.78] : [0, 0];
  return (
    <svg className={`ml-gauge${off ? " off" : ""}`} viewBox="0 0 100 56" role="img" aria-label={label}>
      <path className="track" d="M10 50 A40 40 0 0 1 90 50" />
      {v != null && <path className="fill" d="M10 50 A40 40 0 0 1 90 50" pathLength={100} strokeDasharray={`${at(v) * 100} 100`} />}
      {goal != null && <line className="goal" x1={ix} y1={iy} x2={gx + (gx - 50) * 0.18} y2={gy + (gy - 50) * 0.18} />}
    </svg>
  );
}

/** A part of a whole as a thin bar, for a table cell: n of `of`. */
export function Meter({ n, of, label }: { n: number; of: number; label: string }) {
  const pct = of > 0 ? Math.min(100, (n / of) * 100) : 0;
  return <span className={`ml-meter${pct >= 100 ? " full" : ""}`} role="img" aria-label={label}><i style={{ width: `${pct}%` }} /></span>;
}

export const PARTS = ["head", "broken", "bran", "husk", "loss"] as const;
export type Part = (typeof PARTS)[number];
/** Which part of the paddy each product is. */
export const partOf = (product: string | null): Part | null =>
  !product ? null : product.startsWith("head") ? "head" : product.startsWith("broken") ? "broken" : product === "bran" ? "bran" : product === "husk" ? "husk" : null;

/** The batch's paddy as one bar, split by where each kilogram went; `big` adds the legend under it. */
export function YieldStrip({ parts, input, big }: { parts: Record<Part, number>; input: number; big?: boolean }) {
  const t = useTranslations("mill");
  const kg = (v: number) => Math.round(v).toLocaleString("en-US");
  const shown = PARTS.filter((p) => parts[p] > 0);
  const said = shown.map((p) => t("partKg", { part: t(`part.${p}`), kg: kg(parts[p]) })).join(", ");
  return (
    <figure className={`ml-strip${big ? " big" : ""}`}>
      <div className="ml-strip-bar" role="img" aria-label={t("stripLabel", { kg: kg(input), parts: said })}>
        {shown.map((p) => <span key={p} className={`ml-seg ${p}`} style={{ flexGrow: parts[p] }} />)}
      </div>
      {big && (
        <figcaption className="ml-strip-legend">
          {shown.map((p) => (
            <div key={p} className={`ml-leg ${p}`} style={{ flexGrow: Math.max(parts[p], input * 0.11) }}>
              {/* husk not weighed: what is left is husk and loss together, not dust alone */}
              <span className="ml-leg-name">{p === "loss" && !parts.husk ? t("out.lossHusk") : t(`part.${p}`)}</span>
              <b>{kg(parts[p])}<small> {t("unit.kg")}</small></b>
              <span className="ml-leg-pct">{input ? ((parts[p] / input) * 100).toFixed(1) : 0}%</span>
              {p === "loss" && parts.husk > 0 && <span className="ml-leg-who">{t("dust")}</span>}
            </div>
          ))}
        </figcaption>
      )}
    </figure>
  );
}

/** Whose paddy, for a records list: the mill's own, all customers', or one customer. A row's facet is "own" or the customer's id. */
export function whoseFilter(t: (k: string) => string, rows: { customerId: string | null; customer: string }[]): Filter {
  const names = new Map(rows.flatMap((r) => (r.customerId ? [[r.customerId, r.customer] as const] : [])));
  return { key: "whose", allLabel: t("rec.allWhose"), label: t("rec.whose"), options: [
    ...(rows.some((r) => !r.customerId) ? [{ value: "own", label: t("ownPaddy") }] : []),
    // "cus" keeps "all customers" apart from the one customer when there is only one.
    ...(names.size ? [{ value: [...names.keys(), "cus"].join(","), label: t("rec.cusPaddy") }] : []),
    ...[...names].sort((a, b) => a[1].localeCompare(b[1])).map(([value, label]) => ({ value, label })),
  ] };
}

/** The paddy types a records list holds. */
export const varietyFilter = (t: (k: string) => string, rows: { variety: string }[]): Filter => ({
  key: "variety", allLabel: t("rec.allVarieties"), label: t("rec.variety"),
  options: [...new Set(rows.map((r) => r.variety).filter(Boolean))].sort((a, b) => a.localeCompare(b)).map((v) => ({ value: v, label: v })),
});

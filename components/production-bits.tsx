import Link from "next/link";
import { useTranslations } from "next-intl";
import { Factory, LayoutGrid, ArrowUpRight } from "lucide-react";
import type { Batch, Output, Stage } from "@/lib/production-preview";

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

/** Marks a screen as the preview on sample data, so nobody takes its figures for real ones. */
export function PreviewBadge() {
  const t = useTranslations("mill");
  return <span className="ml-preview" title={t("previewTitle")}>{t("preview")}</span>;
}

/** Own paddy or a customer's: the distinction the whole module keeps. */
export function OwnerPill({ b }: { b: Pick<Batch, "owner" | "customer"> }) {
  const t = useTranslations("mill");
  return b.owner === "OWN"
    ? <span className="ml-owner own">{t("ownPaddy")}</span>
    : <span className="ml-owner cust" title={b.customer}>{t("customersPaddy", { name: b.customer ?? "" })}</span>;
}

type Tab = "factory" | "production" | "customers";

/** The mill surface every production screen sits on, with the same tabs as the factory view. */
export function MillPage({ tab, children }: { tab?: Tab; children: React.ReactNode }) {
  const t = useTranslations("mill");
  const c = (k: Tab) => `fx-tab${tab === k ? " on" : ""}`;
  return (
    <div className="ml">
      <nav className="fx-tabs ml-tabs" aria-label={t("views")}>
        <Link className={c("factory")} href="/"><Factory size={15} aria-hidden="true" /> {t("tab.factory")}</Link>
        <Link className="fx-tab" href="/?view=basic"><LayoutGrid size={15} aria-hidden="true" /> {t("tab.basic")}</Link>
        <Link className={c("production")} href="/production" aria-current={tab === "production" ? "page" : undefined}>{t("tab.production")}</Link>
        <Link className={c("customers")} href="/production/customers" aria-current={tab === "customers" ? "page" : undefined}>{t("tab.customers")}</Link>
      </nav>
      {children}
    </div>
  );
}

const PARTS: (keyof Output)[] = ["head", "broken", "bran", "husk", "loss"];

/** The batch's paddy as one bar, split by where each kilogram went. */
export function YieldStrip({ out, input, big, customer }: { out: Output; input: number; big?: boolean; customer?: string }) {
  const t = useTranslations("mill");
  const kg = (v: number) => Math.round(v).toLocaleString("en-US");
  const parts = PARTS.map((p) => t("partKg", { part: t(`part.${p}`), kg: kg(out[p]) })).join(", ");
  return (
    <figure className={`ml-strip${big ? " big" : ""}`}>
      <div className="ml-strip-bar" role="img" aria-label={t("stripLabel", { kg: kg(input), parts })}>
        {PARTS.map((p) => <span key={p} className={`ml-seg ${p}`} style={{ flexGrow: out[p] }} />)}
      </div>
      {big && (
        <figcaption className="ml-strip-legend">
          {PARTS.map((p) => (
            <div key={p} className={`ml-leg ${p}`} style={{ flexGrow: Math.max(out[p], input * 0.11) }}>
              <span className="ml-leg-name">{t(`part.${p}`)}</span>
              <b>{kg(out[p])}<small> {t("unit.kg")}</small></b>
              <span className="ml-leg-pct">{((out[p] / input) * 100).toFixed(1)}%</span>
              {(customer || p === "loss") && <span className="ml-leg-who">{p === "loss" ? t("dust") : p === "head" ? t("backTo", { name: customer ?? "" }) : t("millKeeps")}</span>}
            </div>
          ))}
        </figcaption>
      )}
    </figure>
  );
}

export const TRACK = ["weigh", "paddy", "drying", "milling", "review", "packing", "dispatch"] as const;
export const AT: Record<Stage, number> = { WEIGH_IN: 0, PADDY_STORE: 1, DRYING: 2, READY_TO_MILL: 3, MILLING: 3, REVIEW: 4, READY_TO_PACK: 5, PACKED: 5, DISPATCHED: 6 };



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

import Link from "next/link";
import { useTranslations } from "next-intl";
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
export function MillPage({ children }: { children: React.ReactNode }) {
  return <div className="ml">{children}</div>;
}

/** A stage's history: its title and actions above one list card, as the ERP's record pages are. */
export function MillRecords({ title, hint, actions, children }: { title: string; hint?: string; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="ml">
      <header className="ml-top">
        <div><h1>{title} {hint && <Hint text={hint} />}</h1></div>
        {actions && <div className="ml-acts">{actions}</div>}
      </header>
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

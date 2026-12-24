"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowRight, Check, ChevronLeft, ChevronRight, Cog, Flame, HandCoins, Package, Printer, Search, Truck, Wheat, X } from "lucide-react";
import { HandBack } from "@/components/customer-board";
import { Meter } from "@/components/production-bits";
import { CancelBatchButton } from "@/components/stage-forms";
import { LoadForm, PackForm, PlanForm, SellForm, UnloadForm } from "@/components/floor-forms";
import type { EmptyBag, PackSize } from "@/lib/mill-batches";
import type { FloorCard, FloorRow, Pay } from "@/lib/mill-floor";
import { LANES, type Lane } from "@/lib/mill-lanes";

/** A picture for each stage, always beside its word: known at a glance by someone who reads slowly. */
const ICONS = { intake: Wheat, drying: Flame, milling: Cog, packing: Package, dispatch: Truck };
const Pic = ({ lane, size = 18, live, fee }: { lane: Lane; size?: number; live?: boolean; fee?: boolean }) => {
  const I = fee ? HandCoins : ICONS[lane];
  return <span className={`mf-pic l-${lane}${live ? " live" : ""}`} aria-hidden="true"><I size={size} /></span>;
};
/** Breaks a line only between words; Burmese otherwise breaks inside one. */
const Words = ({ text }: { text: string }) => text.split(" ").map((w, i) => <span key={i}>{i ? " " : ""}<span className="mf-word">{w}</span></span>);
/** The picture of a job is the stage it takes the paddy to. */
const JOB_LANE: Record<FloorCard["stage"], Lane> = {
  waiting: "drying", inDryer: "drying", toPlan: "milling", toMill: "milling", inMill: "milling", toPack: "packing", toHandBack: "dispatch", toCollect: "dispatch",
};
const nf = (v: number) => Math.round(v).toLocaleString("en-US");
/** For the search box: numbers typed in Burmese digits find the same card. */
const plain = (s: string) => s.trim().toLowerCase().replace(/[၀-၉]/g, (d) => String(d.charCodeAt(0) - 0x1040));
const REFRESH_MS = 60_000;

/** The steps as a flat bar: done, current in the colour of its step (moving while it runs), not yet, skipped. */
const Bar = ({ card }: { card: FloorCard }) => (
  <span className="mf-bar" aria-hidden="true">
    {card.steps.map((s) => <i key={s.key} className={`${s.state} l-${s.lane}${s.state === "now" && card.running ? " run" : ""}`} />)}
  </span>
);

function Status({ card, steps }: { card: FloorCard; steps?: boolean }) {
  const t = useTranslations("mill");
  return (
    <span className="mf-status">
      <b className={`mf-pill l-${card.lane}`}><i className={`mf-dot${card.running ? " live" : ""}`} aria-hidden="true" />{t(`floor.st.${card.stage}`)}</b>
      {steps && <span>{t("floor.stepOf", { n: card.at + 1, of: card.steps.length })}</span>}
    </span>
  );
}

function Whose({ own }: { own: boolean }) {
  const t = useTranslations("mill");
  return <span className={`mf-whose${own ? "" : " cus"}`}>{own ? t("ownPaddy") : t("rec.cusPaddy")}</span>;
}

function Amount({ card }: { card: FloorCard }) {
  const t = useTranslations("mill");
  return <span className="mf-amount"><b>{nf(card.kg)}</b> {t(`floor.unit.${card.unit}`)}
    {card.unit === "paddy" && card.tins ? ` (${nf(card.tins)} ${t("unit.tins")})` : ""}</span>;
}

const Rows = ({ rows }: { rows: FloorRow[] }) => (
  <dl className="mf-rows">{rows.map((r) => <div key={r.k} className={r.strong ? "strong" : undefined}><dt>{r.k}</dt><dd>{r.v}</dd></div>)}</dl>
);

const Said = ({ text }: { text: string }) => <p className="mf-said" role="status"><Check size={20} aria-hidden="true" /><span>{text}</span></p>;

type Tools = { dryers: string[]; sizes: PackSize[]; bags: EmptyBag[]; lastBag: Record<string, string>; now: string; canSetFees: boolean; canBuy: boolean };

/** `open`: the number of the paddy to start on, when a job on another page has just moved it. */
export function MillFloor({ cards, open, ...tools }: { cards: FloorCard[]; open?: string } & Tools) {
  const t = useTranslations("mill");
  const router = useRouter();
  const [whose, setWhose] = useState<"all" | "own" | "cus">("all");
  const [lane, setLane] = useState<Lane | "all">("all");
  const [find, setFind] = useState("");
  /** The open card's key, or the number a job has just given its paddy. */
  const [sel, setSel] = useState<string | null>(open ?? null);
  /** What the last job saved, kept in sight until the next card or job. */
  const [said, setSaid] = useState("");
  /** The card a job has just moved: it is ringed once when the panel closes, so the eye finds where the paddy went. */
  const [moved, setMoved] = useState("");
  /** Whether the panel slides in: only when it opens, not when it goes on to another card. */
  const [slide, setSlide] = useState(true);
  const list = useRef<HTMLDivElement>(null);

  const want = plain(find);
  const seen = cards.filter((c) => plain([c.who, c.variety, c.no].join(" ")).includes(want));
  // The numbers not on the card (its dryer load, its milling batch) count only when nothing on a card matches.
  const found = !want || seen.length ? seen : cards.filter((c) => plain(c.nos.join(" ")).includes(want));
  const mine = found.filter((c) => whose === "all" || c.own === (whose === "own"));
  /** A search looks at every stage and at everyone's paddy; the buttons then narrow what it found. */
  const search = (v: string) => { setFind(v); setWhose("all"); setLane("all"); };
  const shown = mine.filter((c) => lane === "all" || c.lane === lane);
  // A job moves its card to the next stage: the panel follows it even when the picked stage no longer shows it.
  const cur = sel ? cards.find((c) => c.key === sel) ?? cards.find((c) => c.nos.includes(sel)) : undefined;
  const at = cur ? shown.indexOf(cur) : -1;
  const open1 = (key: string) => { setSlide(!cur); setMoved(""); setSaid(""); setSel(key); };
  const go = (by: number) => open1(shown[(Math.max(at, by > 0 ? -1 : 0) + by + shown.length) % shown.length].key);
  const close = () => {
    const key = cur?.key;
    setMoved(said && key ? key : "");
    setSaid("");
    setSel(null);
    // Back to the card it was opened from.
    if (key) requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`)?.focus());
  };

  // What others record shows here within a minute, as on the factory view.
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, REFRESH_MS);
    return () => clearInterval(id);
  }, [router]);

  const lanes = (["all", ...LANES] as const).map((k) => {
    const of = mine.filter((c) => k === "all" || c.lane === k);
    return { k, n: of.length, kg: of.reduce((s, c) => s + (c.unit === "fee" ? 0 : c.kg), 0), live: k !== "all" && of.some((c) => c.running) };
  });

  return (
    <div className="mf">
      <div className="mf-top">
      <div className="mf-pick" role="group" aria-label={t("floor.whose")}>
        {(["all", "own", "cus"] as const).map((k) => (
          <button key={k} type="button" aria-pressed={whose === k} onClick={() => setWhose(k)}>
            {k === "all" ? t("floor.all") : k === "own" ? t("ownPaddy") : t("rec.cusPaddy")} <span>{found.filter((c) => k === "all" || c.own === (k === "own")).length}</span>
          </button>
        ))}
      </div>
      <div className="mf-find">
        <Search size={20} aria-hidden="true" />
        <input type="search" enterKeyHint="search" autoComplete="off" value={find} placeholder={t("floor.find")} aria-label={t("floor.find")} onChange={(e) => search(e.target.value)} />
        {find && <button type="button" aria-label={t("floor.findClear")} onClick={() => search("")}><X size={18} aria-hidden="true" /></button>}
      </div>
      </div>
      <div className="mf-lanes" role="group" aria-label={t("floor.lanes")}>
        {lanes.map(({ k, n, kg, live }) => (
          <button key={k} type="button" className={k === "all" ? undefined : `l-${k}`} aria-pressed={lane === k} onClick={() => setLane(k)}>
            <span className="mf-lane-n">{k !== "all" && <Pic lane={k} live={live} />}<b key={n}>{n}</b></span>
            <span>{k === "all" ? t("floor.all") : k === "dispatch" ? t("floor.handBack") : t(`column.${k}`)}</span>
            <small>{k === "all" ? t("floor.onFloor") : `${nf(kg)} ${t("unit.kg")}`}</small>
          </button>
        ))}
      </div>
      {said && !cur && <Said text={said} />}
      {shown.length === 0 ? (
        <div className="mf-empty">
          <p role="status">{want && !found.length ? t("floor.notFound", { q: find.trim() }) : cards.length ? t("floor.noneHere") : t("floor.empty")}</p>
          {/* The board holds unfinished work only. */}
          {want && !found.length && <Link href={`/production/records?q=${encodeURIComponent(want)}`} className="ml-btn ghost">{t("floor.findRecords")}</Link>}
        </div>
      ) : (
        <div key={`${whose}:${lane}`} className="mf-cards" ref={list}>
          {shown.map((c) => (
            <button key={c.key} type="button" data-key={c.key} className={`mf-card${c.key === moved ? " moved" : ""}`} aria-pressed={c === cur} onClick={() => open1(c.key)}>
              <span className="mf-head"><b className={c.who ? "mf-name" : undefined}>{c.who ? <Words text={c.who} /> : c.no}</b><Whose own={c.own} /></span>
              <span><Amount card={c} /><span className="mf-who">{[c.who && c.no, c.variety !== c.no && c.variety].filter(Boolean).join(", ") || t("track.paddy")}</span></span>
              <span className="mf-road"><Status card={c} /><Bar card={c} /></span>
              {c.due && <span className="mf-due"><HandCoins size={18} aria-hidden="true" />{t("floor.feeOwed", { v: nf(c.due.mmk) })}</span>}
              <span className="mf-next"><Pic lane={JOB_LANE[c.stage]} fee={c.stage === "toCollect"} /><b><Words text={t(`floor.job.${c.stage}`)} /></b><ArrowRight size={18} aria-hidden="true" /></span>
            </button>
          ))}
        </div>
      )}
      {cur && (
        <Panel key={`${cur.key}:${cur.stage}`} card={cur} tools={tools} said={said} slide={slide} onClose={close} onSaid={setSaid} onDone={(no, text) => { setSlide(false); setSaid(text); setSel(no); }}
          pos={at >= 0 ? t("floor.pos", { n: at + 1, of: shown.length }) : cur.no} go={shown.length > 1 ? go : null} />
      )}
    </div>
  );
}

const PAY_LANE: Record<Pay["status"], Lane | null> = { paid: "milling", kind: "milling", part: "drying", unpaid: "dispatch", later: null };

/**
 * Where the money stands, open at the top of the panel: a tag for the state,
 * a bar for how much is settled, and the figures. A farmer's batch is its fee
 * bill; the mill's own paddy is what it still owes the farmers it bought from.
 */
function PayBlock({ pay, variety, collect, note }: { pay: Pay; variety: string; collect: string | null; note: string | null }) {
  const t = useTranslations("mill");
  const lane = PAY_LANE[pay.status], settled = pay.paid + pay.kept, of = pay.billed + pay.kept;
  // A farmer's bills one by one (drying, then milling) and, once there are two, their total.
  const billRows: FloorRow[] = pay.bills.map((b) => ({ k: t(b.kind === "dry" ? "floor.pay.dryBill" : "floor.pay.millBill"), v: mmk(t, b.amount) }));
  const millLater = pay.kind === "fee" && pay.bills.length > 0 && !pay.bills.some((b) => b.kind === "mill");
  const rows: FloorRow[] = pay.status === "later" ? [] : [
    ...(billRows.length ? billRows : [{ k: t(pay.kind === "fee" ? "floor.pay.billed" : "floor.pay.bought"), v: mmk(t, pay.billed) }]),
    ...(billRows.length > 1 ? [{ k: t("floor.pay.total"), v: mmk(t, pay.billed), strong: true }] : []),
    ...(pay.kept > 0 ? [{ k: t("floor.pay.kept"), v: mmk(t, pay.kept) }] : []),
    { k: t("floor.pay.paid"), v: mmk(t, pay.paid) },
    { k: t(pay.kind === "fee" ? "floor.pay.toCollect" : "floor.pay.owed"), v: mmk(t, pay.due), strong: true },
  ];
  return (
    <section className="mf-pay" aria-label={t("floor.pay.title")}>
      <div className="mf-pay-head">
        <h3>{t(pay.kind === "fee" ? "floor.pay.title" : "floor.pay.paddyTitle")}</h3>
        <b className={`mf-pill${lane ? ` l-${lane}` : ""}`}>{pay.status === "paid" || pay.status === "kind" ? <Check size={15} aria-hidden="true" /> : <i className="mf-dot" aria-hidden="true" />}{t(`floor.pay.st.${pay.status}`)}</b>
      </div>
      {of > 0 && <Meter n={settled} of={of} label={t("floor.pay.meter", { paid: nf(settled), of: nf(of) })} />}
      {rows.length > 0 && <Rows rows={rows} />}
      {pay.sold && <>
        <h3 className="mf-pay-sub">{t("floor.pay.soldTitle")}</h3>
        <Rows rows={[
          { k: t("floor.pay.paid"), v: mmk(t, pay.sold.paid) },
          { k: t("floor.pay.owedThem"), v: mmk(t, pay.sold.due), strong: true },
          ...(pay.sold.due > 0.5 && pay.due > 0.5 ? [{ k: t(pay.due >= pay.sold.due ? "floor.pay.netTheyOwe" : "floor.pay.netWeOwe"), v: mmk(t, Math.abs(pay.due - pay.sold.due)), strong: true }] : []),
        ]} />
      </>}
      {(pay.kind === "paddy" || note || millLater) && <p className="mf-note">{pay.kind === "paddy" ? t("floor.pay.paddyNote", { variety, n: pay.open }) : millLater ? t("floor.pay.millLater") : note}</p>}
      {(collect || pay.href || pay.bills.length > 1) && <div className="mf-pay-acts">
        {collect && pay.due > 0.5 && <Link href={collect} className="ml-btn">{t("floor.job.toCollect")}</Link>}
        {pay.bills.length > 1 ? pay.bills.map((b) => <Link key={b.href} href={b.href} className="ml-btn ghost">{t(b.kind === "dry" ? "floor.pay.dryBill" : "floor.pay.millBill")}</Link>)
          : pay.href && <Link href={pay.href} className="ml-btn ghost">{t(pay.kind === "fee" ? "floor.pay.seeBill" : "floor.pay.seeBills")}</Link>}
      </div>}
    </section>
  );
}
const mmk = (t: ReturnType<typeof useTranslations<"mill">>, v: number) => `${nf(v)} ${t("unit.mmk")}`;

/** One card's details over the board: where it is, the next job, its paddy, money and history. Full screen on a phone. */
function Panel({ card, tools, pos, go, said, slide, onClose: shut, onSaid, onDone }: {
  card: FloorCard; tools: Tools; pos: string; go: ((by: number) => void) | null; onClose: () => void; said: string; slide: boolean; onSaid: (text: string) => void; onDone: (no: string, text: string) => void;
}) {
  const t = useTranslations("mill");
  const [form, setForm] = useState<"job" | "direct" | "sell" | null>(null);
  const [step, setStep] = useState(card.at);
  const box = useRef<HTMLElement>(null);
  const { job } = card, s = card.steps[step] ?? card.steps[card.at];
  // The one money figure that matters shows on the folded heading.
  const total = card.money.find((r) => r.strong);
  /** Part of the job is done; the card may still have more of it. */
  const stay = (_: string, text: string) => { onSaid(text); setForm(null); };
  const stepName = (k: string) => t(k === "handBack" || k === "fee" ? `floor.${k}` : `track.${k}`);

  /** Out the way it came in, and quicker; at once where motion is turned down. */
  const leaving = useRef(false);
  const onClose = () => {
    if (leaving.current) return;
    leaving.current = true;
    if (!box.current || matchMedia("(prefers-reduced-motion: reduce)").matches) return shut();
    const out = box.current.animate({ transform: "translateX(40px)", opacity: 0 }, { duration: 160, easing: "cubic-bezier(0.55, 0, 1, 0.45)", fill: "forwards" });
    out.onfinish = shut;
  };

  useEffect(() => { box.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  // The page behind stays put while the panel fills a phone (production.css).
  useEffect(() => {
    document.documentElement.classList.add("mf-open");
    return () => document.documentElement.classList.remove("mf-open");
  }, []);

  const jobText = <><Pic lane={JOB_LANE[card.stage]} fee={card.stage === "toCollect"} size={20} /><span><Words text={t(`floor.job.${card.stage}`)} /></span><ArrowRight size={18} aria-hidden="true" /></>;
  return (
    <section ref={box} tabIndex={-1} className={`mf-panel${slide ? " slide" : ""}${said ? " moved" : ""}`} aria-label={t("floor.details", { no: card.no })}>
      <header className="mf-panel-top">
        <span>{pos}</span>
        {go && <>
          <button type="button" aria-label={t("floor.prev")} onClick={() => go(-1)}><ChevronLeft size={20} aria-hidden="true" /></button>
          <button type="button" aria-label={t("floor.nextOne")} onClick={() => go(1)}><ChevronRight size={20} aria-hidden="true" /></button>
        </>}
        <button type="button" aria-label={t("floor.close")} onClick={onClose}><X size={20} aria-hidden="true" /></button>
      </header>
      <div className="mf-panel-body">
        <div>
          <div className="mf-head"><h2>{card.who || card.variety}</h2><Whose own={card.own} /></div>
          <div className="mf-head"><span className="mf-who">{[card.no !== card.variety && card.no, card.who && card.variety].filter(Boolean).join(", ") || t("track.paddy")}</span><Amount card={card} /></div>
        </div>
        <div>
          <Status card={card} steps />
          <ol className="mf-steps" aria-label={t("progress")}>
            {card.steps.map((x, i) => (
              <li key={x.key}>
                <button type="button" aria-pressed={i === step} onClick={() => setStep(i)}>
                  <i className={`${x.state} l-${x.lane}${x.state === "now" && card.running ? " run" : ""}`} aria-hidden="true" />
                  <Pic lane={x.lane} fee={x.key === "fee"} size={16} />
                  <b>{stepName(x.key)}</b>
                  <span className={x.state === "now" ? `l-${x.lane}` : undefined}>{t(`floor.word.${x.state === "now" ? (card.running ? "running" : "waiting") : x.state}`)}</span>
                </button>
              </li>
            ))}
          </ol>
          <p className="mf-fact"><b>{stepName(s.key)}:</b> {s.fact} {s.at && <span>{s.at}</span>}</p>
        </div>
        {said && <Said key={said} text={said} />}
        <div className={`mf-job l-${JOB_LANE[card.stage]}`}>
          {job.do === "open" ? <Link href={job.href} className="mf-go">{jobText}</Link>
            : <button type="button" className="mf-go" aria-expanded={form === "job"} onClick={() => setForm(form === "job" ? null : "job")}>{jobText}</button>}
          {form === "job" && job.do === "load" && <LoadForm job={job} dryers={tools.dryers} now={tools.now} onDone={onDone} />}
          {form === "job" && job.do === "unload" && <UnloadForm d={job} now={tools.now} onDone={onDone} />}
          {form === "job" && job.do === "plan" && <PlanForm from={job} now={tools.now} onDone={onDone} />}
          {form === "job" && job.do === "pack" && <PackForm job={job} sizes={tools.sizes} bags={tools.bags} lastBag={tools.lastBag} onDone={stay} />}
          {form === "job" && job.do === "handBack" && <HandBack cust={job.cust} bagKg={job.bagKg} onDone={stay} />}
          {form === "direct" && job.do === "load" && <PlanForm from={job} now={tools.now} onDone={onDone} />}
          {form === "sell" && job.do === "load" && !job.own && <SellForm job={job} onDone={onDone} />}
          {/* The farmer's fee owed on all their bills; said once, in the payment block, when that is the same figure. */}
          {card.due && !(card.pay && Math.abs(card.pay.due - card.due.mmk) < 1) && <div className="mf-due"><HandCoins size={18} aria-hidden="true" /><span>{t("floor.feeOwed", { v: nf(card.due.mmk) })}</span>
            {card.due.href && <Link href={card.due.href} className="ml-btn ghost">{t("floor.job.toCollect")}</Link>}</div>}
          <div className="mf-side-acts">
            {job.do === "load" && <button type="button" className="ml-quiet-act" aria-expanded={form === "direct"} onClick={() => setForm(form === "direct" ? null : "direct")}>{t("floor.direct")}</button>}
            {job.do === "load" && !job.own && tools.canBuy && <button type="button" className="ml-quiet-act" aria-expanded={form === "sell"} onClick={() => setForm(form === "sell" ? null : "sell")}>{t("floor.sell")}</button>}
            {card.cancel && <CancelBatchButton {...card.cancel} onDone={onDone} />}
          </div>
        </div>
        {card.pay && <PayBlock pay={card.pay} variety={card.variety} collect={card.due?.href ?? null} note={card.pay.status === "later" ? card.moneyNote : null} />}
        <section><h3>{t("floor.paddy")}</h3><Rows rows={card.facts} /></section>
        <div className="mf-folds">
        {card.money.length > 0 && <details className="mf-fold"><summary><span>{t("floor.money")}</span>{total && <b>{total.k}: {total.v}</b>}</summary><Rows rows={card.money} />
          <p className="mf-note">{card.moneyNote} {tools.canSetFees && <Link href="/production/settings/fee" className="ml-rule-link">{t("floor.setFees")}</Link>}</p></details>}
        {card.history.length > 0 && <details className="mf-fold"><summary>{t("floor.history")}</summary>
          <ol className="mf-history">{card.history.map((h, i) => <li key={i}><b>{h.name}</b><time>{h.at}</time><span>{h.text}</span></li>)}</ol></details>}
        <details className="mf-more mf-fold"><summary>{t("floor.records")}</summary>
          <div>{card.links.map((l) => <Link key={l.href} href={l.href}>{l.label}</Link>)}
            <button type="button" onClick={() => window.print()}><Printer size={16} aria-hidden="true" />{t("floor.print")}</button></div></details>
        </div>
      </div>
    </section>
  );
}

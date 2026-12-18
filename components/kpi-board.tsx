"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

export type KpiTile = {
  key: string; label: string; big: ReactNode; sub?: string; mini?: ReactNode; panel: ReactNode;
  /** A link to #anchor elsewhere on the page opens this tile. */
  anchor?: string;
};

/**
 * Figures as tiles on the mill photo, pressed into a glass card; the picked
 * tile lifts and opens its detail beside it. Used by the production page and
 * a batch. Nothing moves on its own: it changes only when someone picks.
 */
export function KpiBoard({ tiles, initial, label, photo = "/factory/yard/27.webp" }: {
  tiles: KpiTile[]; initial?: string; label: string; photo?: string;
}) {
  const [sel, setSel] = useState(initial ?? tiles[0].key);
  const box = useRef<HTMLElement>(null);
  const cur = tiles.find((x) => x.key === sel) ?? tiles[0];

  // #yield, #money, … from the batch steps open the tile they name.
  const anchors = tiles.filter((x) => x.anchor).map((x) => `${x.anchor}=${x.key}`).join("|");
  useEffect(() => {
    const map = new Map(anchors.split("|").filter(Boolean).map((x) => x.split("=") as [string, string]));
    const pick = () => {
      const k = map.get(location.hash.slice(1));
      if (k) { setSel(k); box.current?.scrollIntoView({ block: "start" }); }
    };
    pick();
    window.addEventListener("hashchange", pick);
    return () => window.removeEventListener("hashchange", pick);
  }, [anchors]);

  return (
    <section ref={box} className="pk" style={{ ["--pk-photo" as string]: `url(${photo})` }} aria-label={label}>
      {tiles.map((x) => x.anchor && <span key={x.anchor} id={x.anchor} className="pk-anchor" />)}
      <div className="pk-tiles" role="tablist" aria-label={label}>
        {tiles.map((x) => (
          <button key={x.key} type="button" role="tab" id={`kpi-${x.key}`} aria-selected={sel === x.key} aria-controls="kpi-panel"
            className="pk-tile" onClick={() => setSel(x.key)}>
            <span>{x.label}</span>
            <b>{x.big}</b>
            {x.sub && <small>{x.sub}</small>}
            {x.mini && <span className="pk-mini" aria-hidden="true">{x.mini}</span>}
          </button>
        ))}
      </div>
      <div className="pk-panel" role="tabpanel" id="kpi-panel" aria-labelledby={`kpi-${cur.key}`}>{cur.panel}</div>
    </section>
  );
}

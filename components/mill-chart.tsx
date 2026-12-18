/**
 * A thin line chart in the mill's style: 1px line, a dashed target, one
 * shaded band with a dot where the line enters and leaves it, and stretches
 * below the target drawn in the warning colour. Plain SVG, drawn on the server.
 */
export function LineChart({ values, target, band, yTicks, xLabels, warnBelow, height = 150, width = 600, label }: {
  values: number[]; target?: number; band?: [number, number]; yTicks: number[]; xLabels: string[];
  /** Points under this value are drawn in the warning colour (a dip worth seeing). */
  warnBelow?: number; height?: number;
  /** Drawing width; give wide cards a wider one so labels and dots keep their size. */
  width?: number; label: string;
}) {
  const W = width, H = height, padR = 34, padB = 18, padT = 6;
  const lo = Math.min(...yTicks), hi = Math.max(...yTicks);
  const x = (i: number) => (i / (values.length - 1)) * (W - padR);
  const y = (v: number) => padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB);
  const pts = values.map((v, i) => `${x(i).toFixed(1)},${y(Math.min(hi, Math.max(lo, v))).toFixed(1)}`);

  // Runs of consecutive points under warnBelow, drawn again on top in the warning colour.
  const runs: string[] = [];
  if (warnBelow != null) {
    let cur: string[] = [];
    values.forEach((v, i) => {
      if (v < warnBelow) cur.push(pts[i]);
      else if (cur.length) { runs.push(cur.join(" ")); cur = []; }
    });
    if (cur.length) runs.push(cur.join(" "));
  }

  return (
    <svg className="mc" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      {yTicks.map((t) => (
        <g key={t}>
          <line x1={0} x2={W - padR} y1={y(t)} y2={y(t)} className="mc-grid" />
          <text x={W} y={y(t) + 3} className="mc-tick" textAnchor="end">{t}</text>
        </g>
      ))}
      {band && <rect x={x(band[0])} width={x(band[1]) - x(band[0])} y={padT} height={H - padT - padB} className="mc-band" />}
      {target != null && <line x1={0} x2={W - padR} y1={y(target)} y2={y(target)} className="mc-target" />}
      <polyline points={pts.join(" ")} className="mc-line" />
      {runs.map((r) => <polyline key={r} points={r} className="mc-line warn" />)}
      {band && [band[0], band[1]].map((i) => <circle key={i} cx={x(i)} cy={y(values[i])} r={3.5} className="mc-dot" />)}
      {xLabels.map((l, i) => (
        <text key={l + i} x={(i / Math.max(1, xLabels.length - 1)) * (W - padR)} y={H - 3} className="mc-tick"
          textAnchor={i === 0 ? "start" : i === xLabels.length - 1 ? "end" : "middle"}>{l}</text>
      ))}
    </svg>
  );
}

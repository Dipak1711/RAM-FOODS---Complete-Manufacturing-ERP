import { useEffect, useRef, useState } from 'react';

export const PALETTE = ['#166534', '#f97316', '#22c55e', '#0ea5e9', '#a16207', '#7c3aed', '#e11d48', '#0d9488'];
const compact = (n: number) => (Math.abs(n) >= 1e7 ? (n / 1e7).toFixed(1) + 'Cr' : Math.abs(n) >= 1e5 ? (n / 1e5).toFixed(1) + 'L' : Math.abs(n) >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(Math.round(n * 10) / 10));
export const Empty = ({ text = 'No data yet' }: { text?: string }) => <div className="chart-empty">{text}</div>;

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return <div className="legend">{items.map((i) => <span key={i.label}><i style={{ background: i.color }} />{i.label}</span>)}</div>;
}

export function GroupedBars({ labels, series, fmt = compact }: { labels: string[]; series: { name: string; color: string; values: number[] }[]; fmt?: (n: number) => string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...series.flatMap((s) => s.values));
  if (!series.some((s) => s.values.some((v) => v > 0))) return <Empty />;
  const W = 520, H = 220, L = 44, B = 26, T = 10, gw = (W - L) / labels.length, bw = Math.min(26, (gw - 10) / series.length);
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="chart-svg" role="img">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (<g key={t}><line x1={L} x2={W} y1={y(max * t)} y2={y(max * t)} stroke="#e6ece7" /><text x={L - 6} y={y(max * t) + 4} textAnchor="end" className="ax">{fmt(max * t)}</text></g>))}
        {labels.map((l, i) => (
          <g key={l} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
            <rect x={L + i * gw} y={T} width={gw} height={H - T - B} fill={hover === i ? '#f1f6f2' : 'transparent'} />
            {series.map((s, k) => { const x = L + i * gw + (gw - bw * series.length) / 2 + k * bw; return <rect key={k} x={x} y={y(s.values[i])} width={bw - 2} height={Math.max(0, H - B - y(s.values[i]))} rx={3} fill={s.color} />; })}
            <text x={L + i * gw + gw / 2} y={H - 8} textAnchor="middle" className="ax">{l}</text>
          </g>))}
      </svg>
      <div className="chart-tip">{hover !== null ? <>{labels[hover]}: {series.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name} <b>{fmt(s.values[hover])}</b></span>)}</> : <span className="muted">Hover over a month to see values</span>}</div>
      <Legend items={series.map((s) => ({ label: s.name, color: s.color }))} />
    </div>
  );
}

export function Lines({ labels, series, fmt = compact }: { labels: string[]; series: { name: string; color: string; values: number[] }[]; fmt?: (n: number) => string }) {
  const max = Math.max(1, ...series.flatMap((s) => s.values));
  if (!series.some((s) => s.values.some((v) => v > 0))) return <Empty />;
  const W = 520, H = 220, L = 44, B = 26, T = 10, step = (W - L - 16) / Math.max(1, labels.length - 1);
  const y = (v: number) => T + (H - T - B) * (1 - v / max); const x = (i: number) => L + 8 + i * step;
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="chart-svg">
        {[0, 0.5, 1].map((t) => (<g key={t}><line x1={L} x2={W} y1={y(max * t)} y2={y(max * t)} stroke="#e6ece7" /><text x={L - 6} y={y(max * t) + 4} textAnchor="end" className="ax">{fmt(max * t)}</text></g>))}
        {labels.map((l, i) => <text key={l} x={x(i)} y={H - 8} textAnchor="middle" className="ax">{l}</text>)}
        {series.map((s) => (<g key={s.name}>
          <polyline fill="none" stroke={s.color} strokeWidth={2.5} strokeLinejoin="round" points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} />
          {s.values.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r={3.5} fill="#fff" stroke={s.color} strokeWidth={2}><title>{`${s.name} ${labels[i]}: ${fmt(v)}`}</title></circle>)}
        </g>))}
      </svg>
      <Legend items={series.map((s) => ({ label: s.name, color: s.color }))} />
    </div>
  );
}

export function HBars({ data, unit = 'KG', color = PALETTE[0] }: { data: { label: string; value: number }[]; unit?: string; color?: string }) {
  const rows = data.filter((d) => d.value > 0).sort((a, b) => b.value - a.value).slice(0, 8);
  if (!rows.length) return <Empty />;
  const max = Math.max(...rows.map((r) => r.value));
  return (
    <div className="hbars">
      {rows.map((r, i) => (
        <div key={r.label} className="hbar"><span className="hl" title={r.label}>{r.label}</span>
          <div className="ht"><div style={{ width: `${(r.value / max) * 100}%`, background: i === 0 ? color : PALETTE[2] }} /></div>
          <span className="hv">{compact(r.value)} {unit}</span></div>
      ))}
    </div>
  );
}

export function Donut({ data, unit = 'KG' }: { data: { label: string; value: number }[]; unit?: string }) {
  const rows = data.filter((d) => d.value > 0);
  const total = rows.reduce((s, r) => s + r.value, 0);
  if (!total) return <Empty />;
  let acc = 0; const R = 70, C = 2 * Math.PI * R;
  return (
    <div className="donut-wrap">
      <svg viewBox="0 0 200 200" className="donut">
        <g transform="rotate(-90 100 100)">
          {rows.map((r, i) => { const len = (r.value / total) * C; const el = <circle key={r.label} cx={100} cy={100} r={R} fill="none" stroke={PALETTE[i % PALETTE.length]} strokeWidth={28} strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-acc}><title>{`${r.label}: ${compact(r.value)} ${unit}`}</title></circle>; acc += len; return el; })}
        </g>
        <text x={100} y={98} textAnchor="middle" className="donut-n">{compact(total)}</text><text x={100} y={116} textAnchor="middle" className="ax">{unit} total</text>
      </svg>
      <div className="donut-legend">{rows.map((r, i) => <div key={r.label}><i style={{ background: PALETTE[i % PALETTE.length] }} /><span>{r.label}</span><b>{Math.round((r.value / total) * 100)}%</b></div>)}</div>
    </div>
  );
}

const trim = (n: number) => String(+n.toFixed(1));
const fmtMoney = (n: number) => (n >= 1e5 ? `${trim(n / 1e5)}L` : n >= 1e3 ? `${trim(n / 1e3)}k` : String(Math.round(n)));
function niceScale(raw: number) {
  const mag = Math.pow(10, Math.floor(Math.log10(raw / 3)));
  for (const m of [1, 2, 2.5, 5, 10]) { const step = m * mag; if (raw / step <= 4) return { step, max: Math.ceil(raw / step) * step }; }
  return { step: raw / 4, max: raw };
}
export function useBox<T extends HTMLElement>() {
  const ref = useRef<T>(null); const [box, setBox] = useState({ w: 0, h: 0 });
  useEffect(() => { const el = ref.current; if (!el) return; const upd = () => setBox({ w: el.clientWidth || 640, h: el.clientHeight || 220 }); upd(); if (typeof ResizeObserver === 'undefined') return; const ro = new ResizeObserver(upd); ro.observe(el); return () => ro.disconnect(); }, []);
  return [ref, box] as const;
}
export function MonthlyBars({ labels, series }: { labels: string[]; series: { name: string; color: string; light: string; values: number[] }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const [ref, box] = useBox<HTMLDivElement>();
  const raw = Math.max(0, ...series.flatMap((s) => s.values));
  if (raw <= 0) return <Empty />;
  const { step, max } = niceScale(raw);
  const W = Math.max(box.w, 200), H = Math.max(box.h, 100), L = 34, B = 20, T = 6, gw = (W - L - 4) / labels.length, bw = Math.max(4, Math.min(11, (gw - 6) / series.length));
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const ticks: number[] = []; for (let t = 0; t <= max + 1e-6; t += step) ticks.push(t);
  const rr = (x: number, yy: number, w: number, h: number) => { const r = Math.min(3, w / 2, h); return `M${x},${yy + h}V${yy + r}Q${x},${yy} ${x + r},${yy}H${x + w - r}Q${x + w},${yy} ${x + w},${yy + r}V${yy + h}Z`; };
  return (
    <div ref={ref} className="chart-fill">
      {box.w > 0 && (
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" className="mb-svg">
          <defs>{series.map((s, k) => <linearGradient key={k} id={`mb${k}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={s.light} /><stop offset="1" stopColor={s.color} /></linearGradient>)}</defs>
          {ticks.map((t) => (<g key={t}><line x1={L} x2={W - 2} y1={y(t)} y2={y(t)} stroke="#e8eee8" /><text x={L - 6} y={y(t) + 3.5} textAnchor="end" className="ax">{t === 0 ? '0L' : fmtMoney(t)}</text></g>))}
          {labels.map((_, i) => <line key={'v' + i} x1={L + i * gw + gw / 2} x2={L + i * gw + gw / 2} y1={T} y2={H - B} stroke="#f2f6f2" />)}
          {labels.map((l, i) => (
            <g key={l} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={L + i * gw} y={T} width={gw} height={H - T - B} fill={hover === i ? 'rgba(47,158,31,.07)' : 'transparent'} />
              {series.map((s, k) => { const x = L + i * gw + (gw - (bw + 2) * series.length) / 2 + k * (bw + 2); const h = Math.max(0, H - B - y(s.values[i])); return h > 0 ? <path key={k} d={rr(x, y(s.values[i]), bw, h)} fill={`url(#mb${k})`} /> : null; })}
              <text x={L + i * gw + gw / 2} y={H - 5} textAnchor="middle" className="ax">{l}</text>
            </g>))}
        </svg>
      )}
      {hover !== null && <div className="chart-tip floating">{labels[hover]}: {series.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name} <b>₹{fmtMoney(s.values[hover])}</b></span>)}</div>}
    </div>
  );
}

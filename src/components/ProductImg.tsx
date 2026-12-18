/** Small drawn picture for a product, so each product looks different (onion colours, garlic, flakes, powder, sack, waste). */
const bulb = (c: string, hi: string, bg: string) => (
  <>
    <rect width="64" height="64" fill={bg} />
    <path d="M32 9c1 4 1 7-1 10" stroke="#5a7d2a" strokeWidth="3" strokeLinecap="round" fill="none" />
    <path d="M32 18c14 2 22 11 22 22 0 9-9 15-22 15S10 49 10 40c0-11 8-20 22-22z" fill={c} />
    <path d="M32 18c-6 6-9 14-9 22s3 12 9 15c6-3 9-7 9-15s-3-16-9-22z" fill={hi} opacity=".45" />
    <path d="M32 55v4M27 54l-2 4M37 54l2 4" stroke="#caa" strokeWidth="1.6" strokeLinecap="round" />
  </>
);
const garlic = (
  <>
    <rect width="64" height="64" fill="#f1efe6" />
    <path d="M32 8c0 5 2 8 3 11" stroke="#8a9a4a" strokeWidth="3" strokeLinecap="round" fill="none" />
    <path d="M32 18c16 4 24 14 22 26-2 9-12 13-22 13S12 53 10 44C8 32 16 22 32 18z" fill="#faf7ee" stroke="#d8d1bb" strokeWidth="1.6" />
    <path d="M32 19c-5 8-7 24 0 37M32 19c9 6 13 22 6 36M32 19c-9 6-13 22-6 36" stroke="#d8d1bb" strokeWidth="1.5" fill="none" />
  </>
);
const flakes = (bg: string, c1: string, c2: string) => (
  <>
    <rect width="64" height="64" fill={bg} />
    {[[18, 40, -20], [30, 46, 12], [42, 40, 30], [24, 30, 40], [38, 28, -35], [32, 36, 5], [48, 48, -10], [14, 50, 25]].map(([x, y, r], i) => (
      <rect key={i} x={x} y={y} width="13" height="7" rx="3" fill={i % 2 ? c1 : c2} transform={`rotate(${r} ${x + 6} ${y + 3})`} />
    ))}
  </>
);
const powder = (
  <>
    <rect width="64" height="64" fill="#fbeed3" />
    <path d="M10 36h44c0 12-9 20-22 20S10 48 10 36z" fill="#b4733b" />
    <path d="M13 36c4-12 12-18 19-18s15 6 19 18z" fill="#e8b552" />
    <path d="M22 30c3-4 7-6 10-6" stroke="#f6d78a" strokeWidth="3" strokeLinecap="round" fill="none" />
  </>
);
const sack = (
  <>
    <rect width="64" height="64" fill="#efe9dc" />
    <path d="M22 14c3 3 17 3 20 0l6 8c4 8 5 20 2 28-2 5-10 8-18 8s-16-3-18-8c-3-8-2-20 2-28z" fill="#c9a26a" />
    <path d="M22 14c3 3 17 3 20 0" stroke="#8a6a38" strokeWidth="2.5" fill="none" />
    <path d="M24 34h16M24 40h16" stroke="#a98348" strokeWidth="2" />
    <path d="M28 18l-1 4M36 18l1 4" stroke="#8a6a38" strokeWidth="2" strokeLinecap="round" />
  </>
);
const waste = (
  <>
    <rect width="64" height="64" fill="#e9e4da" />
    <path d="M14 44c2-14 12-24 30-26-2 16-10 28-30 26z" fill="#9b7b4d" />
    <path d="M18 42c8-6 16-12 22-20" stroke="#6b5230" strokeWidth="2" fill="none" />
    <path d="M30 50c8-2 16-8 20-18-8 0-16 6-20 18z" fill="#b69463" />
  </>
);

export function ProductImg({ name, kind, className = 'pimg' }: { name: string; kind?: string; className?: string }) {
  const n = name.toLowerCase();
  let art;
  if (/garlic/.test(n)) art = garlic;
  else if (/white/.test(n)) art = bulb('#f2ead6', '#fff', '#eef1e4');
  else if (/pink/.test(n)) art = bulb('#e58aa8', '#fff', '#fdeaf0');
  else if (/red|raw|onion/.test(n) && kind !== 'main' && kind !== 'flex') art = bulb('#a8284e', '#e66b8d', '#f7e4e9');
  else if (/flex/.test(n) || kind === 'flex') art = flakes('#fff3d6', '#f2b632', '#e3962a');
  else if (/main/.test(n) || kind === 'main') art = powder;
  else if (/waste|reject/.test(n) || kind === 'waste') art = waste;
  else if (kind === 'raw') art = bulb('#a8284e', '#e66b8d', '#f7e4e9');
  else art = sack;
  return <svg className={className} viewBox="0 0 64 64" aria-hidden="true"><clipPath id="pic-c"><circle cx="32" cy="32" r="32" /></clipPath><g clipPath="url(#pic-c)">{art}</g></svg>;
}

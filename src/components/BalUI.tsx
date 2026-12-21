import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from './Icon';

/** Building blocks that give the Accounting module the Balaji Insurance look. */
export function Bal({ children }: { children: ReactNode }) { return <div className="bal">{children}</div>; }

/** The app header already shows the breadcrumb, so pages add none of their own. */
export function Crumbs(_: { items: { label: string; to?: string }[] }) { return null; }
export function Title({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="page-head"><h1>{title}</h1><div className="pa">{children}</div></div>;
}

export interface BCol<T> { h: string; r?: boolean; cell: (row: T) => ReactNode; text?: (row: T) => string | number }
/** Bordered table with search and "Showing x to y of z" pagination. */
export function BTable<T extends { id: string }>({ rows, cols, search = 'Search…', noun = 'records', pageSize = 10, empty = 'Nothing found.', footer, extra, searchable = true }: {
  rows: T[]; cols: BCol<T>[]; search?: string; noun?: string; pageSize?: number; empty?: string; footer?: ReactNode; extra?: ReactNode; searchable?: boolean;
}) {
  const [q, setQ] = useState(''); const [page, setPage] = useState(1); const [per, setPer] = useState(pageSize);
  const filtered = useMemo(() => { const s = q.trim().toLowerCase(); return s ? rows.filter((r) => cols.some((c) => c.text && String(c.text(r)).toLowerCase().includes(s))) : rows; }, [rows, q, cols]);
  const pages = Math.max(1, Math.ceil(filtered.length / per)); const cur = Math.min(page, pages); const start = (cur - 1) * per;
  const shown = filtered.slice(start, start + per);
  const nums = (() => { if (pages <= 5) return Array.from({ length: pages }, (_, i) => i + 1); const set = new Set([1, pages, cur - 1, cur, cur + 1].filter((n) => n >= 1 && n <= pages)); const a = [...set].sort((x, y) => x - y); const out: (number | '…')[] = []; a.forEach((n, i) => { if (i && n - a[i - 1] > 1) out.push('…'); out.push(n); }); return out; })();
  return (
    <>
      {(searchable || extra) && <div className="toolrow">
        {searchable ? <div className="bsearch"><Icon name="search" size={16} /><input placeholder={search} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></div> : <span />}
        {extra}
      </div>}
      <div className="bcard">
        <div style={{ overflowX: 'auto' }}>
          <table className="btable">
            <thead><tr>{cols.map((c) => <th key={c.h} className={c.r ? 'r' : ''}>{c.h}</th>)}</tr></thead>
            <tbody>
              {shown.length === 0 ? <tr><td className="empty" colSpan={cols.length}>{empty}</td></tr> : shown.map((r) => <tr key={r.id}>{cols.map((c) => <td key={c.h} className={c.r ? 'r' : ''}>{c.cell(r)}</td>)}</tr>)}
            </tbody>
            {footer && <tfoot>{footer}</tfoot>}
          </table>
        </div>
        <div className="pager">
          <span>Showing {filtered.length === 0 ? 0 : start + 1} to {Math.min(start + per, filtered.length)} of {filtered.length} {noun}</span>
          <div className="pg">
            <span>Rows per page</span>
            <select value={per} onChange={(e) => { setPer(+e.target.value); setPage(1); }}>{[10, 25, 50].map((n) => <option key={n}>{n}</option>)}</select>
            <button disabled={cur === 1} onClick={() => setPage(cur - 1)}>‹</button>
            {nums.map((n, i) => (n === '…' ? <span key={i}>…</span> : <button key={n} className={n === cur ? 'on' : ''} onClick={() => setPage(n)}>{n}</button>))}
            <button disabled={cur === pages} onClick={() => setPage(cur + 1)}>›</button>
          </div>
        </div>
      </div>
    </>
  );
}

export function Pills({ onView, onEdit, onPrint, onDelete }: { onView?: () => void; onEdit?: () => void; onPrint?: () => void; onDelete?: () => void }) {
  return (
    <div className="acts">
      {onView && <button className="pill view" onClick={onView}><Icon name="eye" size={12} /> View</button>}
      {onEdit && <button className="pill edit" onClick={onEdit}><Icon name="edit" size={12} /> Edit</button>}
      {onPrint && <button className="pill print" onClick={onPrint}><Icon name="print" size={12} /> Print</button>}
      {onDelete && <button className="pill del" onClick={onDelete}><Icon name="trash" size={12} /> Delete</button>}
    </div>
  );
}

export function Btn({ kind = '', icon, children, ...p }: { kind?: 'pri' | 'org' | ''; icon?: string; children: ReactNode; onClick?: () => void; disabled?: boolean }) {
  return <button className={`bbtn ${kind}`} {...p}>{icon && <Icon name={icon} size={16} />}{children}</button>;
}

export function FL({ label, req, hint, children }: { label: string; req?: boolean; hint?: string; children: ReactNode }) {
  return <div><label className="fl">{label}{req && <> <i>*</i></>}{hint && <> <small>{hint}</small></>}</label>{children}</div>;
}

export interface AOpt { id: string; name: string; group: string }
export function AccSelect({ options, value, onChange, placeholder = 'Select account' }: { options: AOpt[]; value: string; onChange: (id: string) => void; placeholder?: string }) {
  const [open, setOpen] = useState(false); const [q, setQ] = useState(''); const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) { setOpen(false); setQ(''); } }; document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h); }, []);
  const cur = options.find((o) => o.id === value);
  const list = options.filter((o) => `${o.name} ${o.group}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="asel" ref={ref}>
      <div className="bin sel" onClick={() => setOpen(!open)}><span style={{ color: cur ? undefined : '#9ca3af' }}>{cur ? cur.name : placeholder}</span><Icon name="down" size={14} /></div>
      {open && <div className="pop"><input autoFocus placeholder="Search account…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="opts">{list.length === 0 ? <div className="opt" style={{ color: '#6b7280' }}>No accounts found</div> : list.map((o) => <div key={o.id} className="opt" onClick={() => { onChange(o.id); setOpen(false); setQ(''); }}>{o.name}<small>{o.group}</small></div>)}</div></div>}
    </div>
  );
}

export function VCard({ title, text, icon, tone, to, link }: { title: string; text: string; icon: string; tone: string; to: string; link?: string }) {
  const nav = useNavigate();
  return (
    <div className="vcard" role="button" tabIndex={0} onClick={() => nav(to)} onKeyDown={(e) => e.key === 'Enter' && nav(to)}>
      <div className="vh"><div className={`ib ${tone}`}><Icon name={icon} size={24} /></div><div className="vt">{title}</div></div>
      <div className="vl" style={{ color: 'var(--bp)' }}>{link || `Create ${title}`} <Icon name="chevron" size={14} /></div>
    </div>
  );
}

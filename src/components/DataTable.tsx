import { ReactNode, useMemo, useState } from 'react';
import { Icon } from './Icon';
import { EmptyState } from './ui';
import { exportExcel, printHtml, reportHtml } from '../core/export';

export interface Column<T> {
  header: string; render?: (r: T) => ReactNode; text?: (r: T) => string | number; align?: 'right' | 'center'; width?: number; noExport?: boolean; noSort?: boolean;
}
export function DataTable<T extends { id: string }>({ rows, columns, search = true, exportName, title, emptyTitle = 'Nothing here yet', emptyText, emptyAction, onRowClick, toolbar, pageSize = 25, footer, filters, exportTotals }: {
  rows: T[]; columns: Column<T>[]; search?: boolean; exportName?: string; title?: string; emptyTitle?: string; emptyText?: string; emptyAction?: ReactNode;
  onRowClick?: (r: T) => void; toolbar?: ReactNode; pageSize?: number; footer?: (rows: T[]) => ReactNode; filters?: ReactNode; exportTotals?: (rows: T[]) => (string | number)[];
}) {
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<{ i: number; dir: 1 | -1 } | null>(null);
  const [page, setPage] = useState(0);
  const txt = (c: Column<T>, r: T): string | number => (c.text ? c.text(r) : '');
  const filtered = useMemo(() => {
    let out = rows;
    const s = q.trim().toLowerCase();
    if (s) out = out.filter((r) => columns.some((c) => String(txt(c, r)).toLowerCase().includes(s)));
    if (sort) {
      const c = columns[sort.i];
      out = [...out].sort((a, b) => {
        const x = txt(c, a), y = txt(c, b);
        return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * sort.dir;
      });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, q, sort]);
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const cur = Math.min(page, pages - 1);
  const shown = filtered.slice(cur * pageSize, cur * pageSize + pageSize);
  const expCols = columns.filter((c) => !c.noExport && c.text);
  const expRows = () => filtered.map((r) => expCols.map((c) => txt(c, r)));
  return (
    <div className="table-card">
      <div className="table-toolbar">
        {search && <div className="search"><Icon name="search" size={16} /><input placeholder="Search…" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} /></div>}
        {filters}
        <div className="grow" />
        {toolbar}
        {exportName && filtered.length > 0 && (
          <div className="tbl-export">
            <button className="btn btn-ghost btn-sm" onClick={() => exportExcel(exportName, title || exportName, expCols.map((c) => ({ header: c.header, num: c.align === 'right' })), expRows(), exportTotals?.(filtered))}><Icon name="download" size={15} />Excel</button>
            <button className="btn btn-ghost btn-sm" onClick={() => printHtml(reportHtml(title || exportName, `${filtered.length} records`, expCols.map((c) => ({ header: c.header, num: c.align === 'right' })), expRows(), exportTotals?.(filtered)))}><Icon name="print" size={15} />PDF</button>
          </div>
        )}
      </div>
      {rows.length === 0 ? <EmptyState title={emptyTitle} text={emptyText} action={emptyAction} /> : filtered.length === 0 ? <EmptyState title="No matching records" text="Try a different search or filter." /> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr>{columns.map((c, i) => (
              <th key={i} className={c.align ? `t-${c.align}` : ''} style={c.width ? { width: c.width } : undefined} onClick={() => !c.noSort && c.text && setSort(sort?.i === i ? (sort.dir === 1 ? { i, dir: -1 } : null) : { i, dir: 1 })}>
                {c.header}{sort?.i === i && <span className="sort">{sort.dir === 1 ? ' ▲' : ' ▼'}</span>}
              </th>))}</tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className={onRowClick ? 'clickable' : ''} onClick={() => onRowClick?.(r)}>
                  {columns.map((c, i) => <td key={i} data-label={c.header} className={c.align ? `t-${c.align}` : ''}>{c.render ? c.render(r) : String(txt(c, r))}</td>)}
                </tr>
              ))}
            </tbody>
            {footer && <tfoot>{footer(filtered)}</tfoot>}
          </table>
        </div>
      )}
      {filtered.length > pageSize && (
        <div className="pager"><span>{cur * pageSize + 1}–{Math.min(filtered.length, (cur + 1) * pageSize)} of {filtered.length}</span>
          <button className="btn btn-ghost btn-sm" disabled={cur === 0} onClick={() => setPage(cur - 1)}>Previous</button>
          <button className="btn btn-ghost btn-sm" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>Next</button></div>
      )}
    </div>
  );
}

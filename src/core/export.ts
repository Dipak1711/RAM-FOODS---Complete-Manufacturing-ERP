import { getSettings } from './store';

export const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function downloadFile(name: string, content: BlobPart, mime: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const BASE_PRINT_CSS = `
*{box-sizing:border-box}body{font-family:'Segoe UI',Arial,sans-serif;color:#1a2e22;margin:0;padding:24px;font-size:13px}
h1,h2,h3{margin:0}.muted{color:#5b6b61}.right{text-align:right}.center{text-align:center}
table{width:100%;border-collapse:collapse}th{background:#14532d;color:#fff;text-align:left;padding:8px 10px;font-size:12px}
td{padding:7px 10px;border-bottom:1px solid #e3e8e4;vertical-align:top}tr:nth-child(even) td{background:#f8faf8}
td.num,th.num{text-align:right;white-space:nowrap}tfoot td{font-weight:700;background:#eef5ef!important;border-top:2px solid #14532d}
.brand{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #14532d;padding-bottom:12px;margin-bottom:16px}
.brand .name{font-size:24px;font-weight:800;color:#14532d;letter-spacing:.5px}.brand .tag{color:#f97316;font-weight:600;font-size:12px}
.doc-title{font-size:20px;font-weight:700;color:#14532d;text-align:right}.box{border:1px solid #dfe6e0;border-radius:8px;padding:10px 12px}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:14px}.kv{display:flex;justify-content:space-between;gap:12px;padding:3px 0}
.totals{margin-left:auto;width:320px;margin-top:12px}.totals .kv{border-bottom:1px dashed #d5ddd7}.totals .grand{font-size:16px;font-weight:800;color:#14532d;border-top:2px solid #14532d;border-bottom:none;padding-top:6px}
.words{margin-top:12px;font-style:italic}.sign{display:flex;justify-content:space-between;margin-top:50px}.sign div{border-top:1px solid #333;padding-top:4px;width:200px;text-align:center}
.foot{margin-top:24px;border-top:1px solid #dfe6e0;padding-top:8px;font-size:11px;color:#5b6b61}
.stamp{display:inline-block;padding:2px 10px;border:2px solid #14532d;color:#14532d;border-radius:6px;font-weight:800;text-transform:uppercase;font-size:12px}
@media print{body{padding:0}@page{margin:12mm}}`;

export function wrapDoc(title: string, body: string) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${BASE_PRINT_CSS}</style></head><body>${body}</body></html>`;
}

export function printHtml(html: string) {
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(f);
  const d = f.contentWindow!.document; d.open(); d.write(html); d.close();
  setTimeout(() => { f.contentWindow!.focus(); f.contentWindow!.print(); setTimeout(() => f.remove(), 1500); }, 300);
}

export interface ExportCol { header: string; num?: boolean }
export function companyHeader(docTitle: string, extra = '') {
  const c = getSettings().company;
  return `<div class="brand"><div><div class="name">${esc(c.name)}</div><div class="tag">${esc(c.tagline)}</div>
  <div class="muted" style="margin-top:4px">${esc([c.address, c.city, c.state].filter(Boolean).join(', '))}${c.mobile ? '<br>Mobile: ' + esc(c.mobile) : ''}${c.email ? ' · ' + esc(c.email) : ''}${c.gstin ? '<br>GSTIN: ' + esc(c.gstin) : ''}</div></div>
  <div><div class="doc-title">${esc(docTitle)}</div>${extra}</div></div>`;
}

export function reportHtml(title: string, subtitle: string, cols: ExportCol[], rows: (string | number)[][], totals?: (string | number)[]) {
  const th = cols.map((c) => `<th class="${c.num ? 'num' : ''}">${esc(c.header)}</th>`).join('');
  const tr = rows.map((r) => `<tr>${r.map((v, i) => `<td class="${cols[i]?.num ? 'num' : ''}">${esc(v)}</td>`).join('')}</tr>`).join('');
  const tf = totals ? `<tfoot><tr>${totals.map((v, i) => `<td class="${cols[i]?.num ? 'num' : ''}">${esc(v)}</td>`).join('')}</tr></tfoot>` : '';
  return wrapDoc(title, `${companyHeader(title, `<div class="muted right">${esc(subtitle)}</div>`)}<table><thead><tr>${th}</tr></thead><tbody>${tr}</tbody>${tf}</table>
  <div class="foot">Generated on ${new Date().toLocaleString('en-IN')} · ${esc(getSettings().company.name)}</div>`);
}

/** Excel-compatible file (opens directly in Excel / Google Sheets / Numbers). */
export function exportExcel(filename: string, title: string, cols: ExportCol[], rows: (string | number)[][], totals?: (string | number)[]) {
  const th = cols.map((c) => `<th style="background:#14532d;color:#fff">${esc(c.header)}</th>`).join('');
  const cell = (v: string | number) => (typeof v === 'number' ? `<td x:num="${v}" style="mso-number-format:'0.00'">${v}</td>` : `<td style="mso-number-format:'\\@'">${esc(v)}</td>`);
  const tr = rows.map((r) => `<tr>${r.map(cell).join('')}</tr>`).join('');
  const tf = totals ? `<tr style="font-weight:bold">${totals.map(cell).join('')}</tr>` : '';
  const html = `<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"></head><body><table border="1"><tr><td colspan="${cols.length}" style="font-size:16px;font-weight:bold">${esc(getSettings().company.name)} – ${esc(title)}</td></tr><tr>${th}</tr>${tr}${tf}</table></body></html>`;
  downloadFile(filename.replace(/\.(xls|xlsx|csv)$/i, '') + '.xls', '\ufeff' + html, 'application/vnd.ms-excel');
}

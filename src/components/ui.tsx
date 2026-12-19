import { ReactNode, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { Icon } from './Icon';
import { useDB, save } from '../core/store';
import type { CollectionName } from '../core/types';
import { errMsg } from '../core/services';

// ---------- toast & confirm (global, callable from anywhere) ----------
interface Toast { id: number; type: 'success' | 'error' | 'info'; msg: string }
let toasts: Toast[] = []; let tid = 0;
const tl = new Set<() => void>();
const emitT = () => tl.forEach((l) => l());
export const toast = (msg: string, type: Toast['type'] = 'success') => {
  const id = ++tid; toasts = [...toasts, { id, type, msg }]; emitT();
  setTimeout(() => { toasts = toasts.filter((t) => t.id !== id); emitT(); }, type === 'error' ? 6000 : 3500);
};
export const toastError = (e: unknown) => toast(errMsg(e), 'error');

interface ConfirmState { title: string; message: ReactNode; confirmLabel: string; danger: boolean; resolve: (v: boolean) => void; requireText?: string }
let confirmState: ConfirmState | null = null;
const cl = new Set<() => void>();
export const confirmDialog = (o: { title: string; message: ReactNode; confirmLabel?: string; danger?: boolean; requireText?: string }) =>
  new Promise<boolean>((resolve) => { confirmState = { title: o.title, message: o.message, confirmLabel: o.confirmLabel || 'Confirm', danger: !!o.danger, resolve, requireText: o.requireText }; cl.forEach((l) => l()); });

export function UIHost() {
  const ts = useSyncExternalStore((l) => { tl.add(l); return () => tl.delete(l); }, () => toasts);
  const cs = useSyncExternalStore((l) => { cl.add(l); return () => cl.delete(l); }, () => confirmState);
  const [typed, setTyped] = useState('');
  const close = (v: boolean) => { if (!cs) return; cs.resolve(v); confirmState = null; setTyped(''); cl.forEach((l) => l()); };
  return (
    <>
      <div className="toasts" role="status" aria-live="polite">
        {ts.map((t) => (
          <div key={t.id} className={`toast toast-${t.type}`}>
            <Icon name={t.type === 'success' ? 'check' : t.type === 'error' ? 'alert' : 'info'} size={18} />
            <span>{t.msg}</span>
          </div>
        ))}
      </div>
      {cs && (
        <Modal title={cs.title} size="sm" onClose={() => close(false)}
          footer={<>
            <button className="btn btn-ghost" onClick={() => close(false)}>Cancel</button>
            <button className={`btn ${cs.danger ? 'btn-danger' : 'btn-primary'}`} disabled={!!cs.requireText && typed !== cs.requireText} onClick={() => close(true)}>{cs.confirmLabel}</button>
          </>}>
          <div className="confirm-msg">{cs.message}</div>
          {cs.requireText && (
            <div style={{ marginTop: 12 }}>
              <label className="label">Type <b>{cs.requireText}</b> to continue</label>
              <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus />
            </div>
          )}
        </Modal>
      )}
    </>
  );
}

// ---------- modal ----------
export function Modal({ title, children, footer, onClose, size = 'md', page }: { title: ReactNode; children: ReactNode; footer?: ReactNode; onClose: () => void; size?: 'sm' | 'md' | 'lg' | 'xl'; page?: boolean }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key !== 'Escape') return; const all = document.querySelectorAll('.modal-backdrop'); if (all[all.length - 1] === ref.current) onClose(); }; // only the top layer
    document.addEventListener('keydown', h);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = ''; };
  }, [onClose]);
  // a full-page form must go away when the user clicks any sidebar link (even to the same route)
  const ref = useRef<HTMLDivElement>(null);
  const loc = useLocation(); const startKey = useRef(loc.key); const closeRef = useRef(onClose); closeRef.current = onClose;
  useEffect(() => { if (loc.key !== startKey.current && page) closeRef.current(); }, [loc.key]); // eslint-disable-line react-hooks/exhaustive-deps
  // portal to <body>: a dialog opened from inside a full-page form must not inherit that page's styles
  return createPortal(
    <div ref={ref} className={`modal-backdrop ${page ? 'page' : ''}`} onMouseDown={(e) => !page && e.target === e.currentTarget && onClose()}>
      <div className={`modal modal-${size}`} role="dialog" aria-modal="true">
        <div className="modal-head">{page && <button className="btn btn-ghost btn-sm" onClick={onClose}>← Back</button>}<h3>{title}</h3>{!page && <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" /></button>}</div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  ,
    document.body,
  );
}

// ---------- small pieces ----------
const badgeTone = (s: string): string => {
  const x = s.toLowerCase();
  if (['paid', 'completed', 'cleared', 'received', 'fulfilled', 'invoiced', 'delivered', 'active'].includes(x)) return 'green';
  if (['partial', 'in progress', 'in process', 'issued', 'in transit', 'sent', 'ready to deliver', 'open'].includes(x)) return 'orange';
  if (['unpaid', 'bounced', 'cancelled', 'pending'].includes(x)) return 'red';
  return 'gray';
};
export const Badge = ({ children, tone }: { children: string; tone?: 'green' | 'orange' | 'red' | 'gray' | 'blue' }) => <span className={`badge badge-${tone || badgeTone(children)}`}>{children}</span>;

export function PageHeader({ title, subtitle, actions, eyebrow }: { title: string; subtitle?: string; actions?: ReactNode; eyebrow?: string }) {
  return (
    <div className="page-head">
      <div>{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h1>{title}</h1></div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}
export const Card = ({ title, actions, children, className, pad = true }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) => (
  <section className={`card ${className || ''}`}>
    {(title || actions) && <div className="card-head"><h3>{title}</h3><div className="card-actions">{actions}</div></div>}
    <div className={pad ? 'card-body' : 'card-nopad'}>{children}</div>
  </section>
);
export function Stat({ label, value, sub, icon, tone = 'green', onClick }: { label: string; value: ReactNode; sub?: ReactNode; icon: string; tone?: 'green' | 'orange' | 'blue' | 'red'; onClick?: () => void }) {
  return (
    <button className={`stat stat-${tone}`} onClick={onClick} disabled={!onClick}>
      <span className="stat-icon"><Icon name={icon} size={20} /></span>
      <span className="stat-body"><span className="stat-label">{label}</span><span className="stat-value">{value}</span>{sub && <span className="stat-sub">{sub}</span>}</span>
    </button>
  );
}
export const EmptyState = ({ title, text, action }: { title: string; text?: string; action?: ReactNode }) => (
  <div className="empty"><div className="empty-icon"><Icon name="box" size={28} /></div><h4>{title}</h4>{text && <p>{text}</p>}{action}</div>
);
export const Tabs = ({ tabs, value, onChange }: { tabs: { id: string; label: string; count?: number }[]; value: string; onChange: (id: string) => void }) => (
  <div className="tabs" role="tablist">
    {tabs.map((t) => (
      <button key={t.id} role="tab" aria-selected={t.id === value} className={`tab ${t.id === value ? 'active' : ''}`} onClick={() => onChange(t.id)}>
        {t.label}{t.count !== undefined && <span className="tab-count">{t.count}</span>}
      </button>
    ))}
  </div>
);
const summaryIcon = (label: string, tone?: string) => {
  const l = label.toLowerCase();
  if (/paid|received|collected|cleared/.test(l)) return 'check';
  if (/pending|due|overdue|outstanding|to receive|to pay|balance|unpaid/.test(l)) return tone === 'red' ? 'alert' : 'clock';
  if (/amount|charge|value|total|cost|rate|price|₹|brokerage|expense|payable|receivable/.test(l)) return 'rupee';
  if (/kg|stock|qty|quantity|weight|bags|output|input|waste|yield/.test(l)) return 'box';
  if (/batch|process|production/.test(l)) return 'factory';
  return 'file';
};
export const SummaryRow = ({ items }: { items: { label: string; value: ReactNode; tone?: string }[] }) => (
  <div className="summary-row">{items.map((i) => (
    <div key={i.label} className={`summary-item ${i.tone || 'green'}`}>
      <span className="si-ic"><Icon name={summaryIcon(i.label, i.tone)} size={18} /></span>
      <div className="si-txt"><span className="si-l">{i.label}</span><b className="si-v">{i.value}</b></div>
    </div>))}</div>
);

// ---------- form controls ----------
export function Field({ label, required, error, hint, children, span }: { label: string; required?: boolean; error?: string; hint?: string; children: ReactNode; span?: 1 | 2 | 3 | 4 }) {
  return (
    <div className={`field ${error ? 'has-error' : ''}`} style={span ? { gridColumn: `span ${span}` } : undefined}>
      <label className="label">{label}{required && <i>*</i>}</label>
      {children}
      {error ? <small className="err">{error}</small> : hint ? <small className="hint">{hint}</small> : null}
    </div>
  );
}
export const FormGrid = ({ children, cols = 3 }: { children: ReactNode; cols?: 2 | 3 | 4 }) => <div className={`form-grid cols-${cols}`}>{children}</div>;
export const Section = ({ title, children }: { title: string; children: ReactNode }) => <div className="form-section"><h4>{title}</h4>{children}</div>;

type V = string | number;
export const Input = ({ value, onChange, type = 'text', ...rest }: { value: V; onChange: (v: string) => void; type?: string; placeholder?: string; disabled?: boolean; min?: number | string; step?: string; autoFocus?: boolean; readOnly?: boolean; onFocus?: () => void }) => (
  <input className="input" type={type} value={value} onChange={(e) => onChange(e.target.value)} onWheel={(e) => type === 'number' && (e.target as HTMLInputElement).blur()} {...rest} />
);
/** Number box: a zero clears when you click into it (so typing never gives 010), and leading zeros are dropped as you type. */
export const NumInput = ({ value, onChange, ...p }: { value: V; onChange: (v: string) => void; placeholder?: string; disabled?: boolean; readOnly?: boolean }) => (
  <Input type="number" min={0} step="any" placeholder="0" value={value} {...p}
    onChange={(v) => onChange(/^0\d/.test(v) ? v.replace(/^0+(?=\d)/, '') : v)}
    onFocus={() => { if (!p.readOnly && !p.disabled && value !== '' && Number(value) === 0) onChange(''); }} />
);
export const Textarea = ({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) => <textarea className="input" rows={2} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />;
export interface Opt { value: string; label: string }
export const Select = ({ value, onChange, options, placeholder = 'Select…', disabled }: { value: string; onChange: (v: string) => void; options: Opt[]; placeholder?: string; disabled?: boolean }) => (
  <select className="input" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
    <option value="">{placeholder}</option>
    {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
  </select>
);
export const ReadOnly = ({ children, strong }: { children: ReactNode; strong?: boolean }) => <div className={`readonly ${strong ? 'strong' : ''}`}>{children}</div>;

export function FileInput({ value, onChange }: { value?: { name: string; dataUrl: string }; onChange: (v?: { name: string; dataUrl: string }) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="file-input">
      <input ref={ref} type="file" accept="image/*,.pdf" hidden onChange={(e) => {
        const f = e.target.files?.[0]; if (!f) return;
        if (f.size > 400 * 1024) { toast('File is too large. Please attach a file under 400 KB.', 'error'); return; }
        const r = new FileReader(); r.onload = () => onChange({ name: f.name, dataUrl: String(r.result) }); r.readAsDataURL(f);
      }} />
      {value ? (
        <span className="file-chip"><Icon name="file" size={15} /><a href={value.dataUrl} download={value.name}>{value.name}</a><button type="button" onClick={() => onChange(undefined)} aria-label="Remove"><Icon name="x" size={14} /></button></span>
      ) : <button type="button" className="btn btn-ghost btn-sm" onClick={() => ref.current?.click()}><Icon name="upload" size={15} />Attach bill</button>}
    </div>
  );
}

/** Dropdown for a master list with a quick "+" to add a new entry without leaving the form. */
export function MasterSelect({ master, value, onChange, filter, placeholder, quickAdd, disabled, defaults }: {
  master: Extract<CollectionName, 'suppliers' | 'customers' | 'brokers' | 'products' | 'godowns' | 'departments' | 'divisions' | 'units' | 'paymentModes' | 'jobWorkCompanies' | 'jobWorkTypes' | 'categories' | 'expenseCategories'>;
  value: string; onChange: (v: string) => void; filter?: (r: any) => boolean; placeholder?: string; quickAdd?: boolean; disabled?: boolean; defaults?: Record<string, unknown>;
}) {
  const db = useDB();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const rows = (db[master] as any[]).filter(filter || (() => true)).sort((a, b) => a.name.localeCompare(b.name));
  const labels: Record<string, string> = { suppliers: 'supplier', customers: 'customer', brokers: 'broker', products: 'product', godowns: 'godown', departments: 'department', divisions: 'division', units: 'unit', paymentModes: 'payment mode', jobWorkCompanies: 'company', jobWorkTypes: 'work type', categories: 'category', expenseCategories: 'expense type' };
  const canAdd = quickAdd !== false && !['units', 'paymentModes', 'categories'].includes(master);
  const selected = rows.find((r) => r.id === value);
  const create = () => {
    if (!name.trim()) return;
    const extra: Record<string, unknown> = { ...(defaults || {}) };
    if (master === 'brokers') Object.assign(extra, { commissionType: 'percent', commissionRate: 0 });
    if (master === 'products' && !extra.categoryId) { toast('Select a category first.', 'error'); return; }
    try { const r = save(master as any, { name: name.trim(), ...extra } as any); onChange(r.id); setAdding(false); setName(''); toast(`New ${labels[master]} added.`); } catch (e) { toastError(e); }
  };
  return (
    <>
    <div className="master-select">
      <select className="input" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        <option value="">{placeholder || `Select ${labels[master]}…`}</option>
        {rows.map((r) => <option key={r.id} value={r.id}>{master === 'units' && r.toKg !== 1 ? `${r.name} (1 = ${r.toKg} KG)` : r.name}</option>)}
      </select>
      {canAdd && !disabled && <button type="button" className="icon-btn add" title={`Add new ${labels[master]}`} onClick={() => setAdding(true)}><Icon name="plus" size={16} /></button>}
      {adding && (
        <Modal title={`Add new ${labels[master]}`} size="sm" onClose={() => setAdding(false)} footer={<><button className="btn btn-ghost" onClick={() => setAdding(false)}>Cancel</button><button className="btn btn-primary" onClick={create}>Add</button></>}>
          <Field label="Name" required><Input value={name} onChange={setName} autoFocus placeholder={`Enter ${labels[master]} name`} /></Field>
          <p className="hint" style={{ marginTop: 8 }}>You can add more details later from Masters &amp; Settings.</p>
        </Modal>
      )}
    </div>
    {master === 'units' && selected && selected.toKg !== 1 && <div className="hint unit-hint">1 {selected.name} = {selected.toKg} KG</div>}
    </>
  );
}

/** On/off switch with a label. */
export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="toggle">
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="toggle-track"><span className="toggle-dot" /></span>
      <span className="toggle-text"><b>{label}</b>{hint && <small>{hint}</small>}</span>
    </label>
  );
}

export function RowActions({ onView, onEdit, onDelete, onPrint, extra }: { onView?: () => void; onEdit?: () => void; onDelete?: () => void; onPrint?: () => void; extra?: ReactNode }) {
  return (
    <div className="row-actions" onClick={(e) => e.stopPropagation()}>
      {extra}
      {onView && <button className="icon-btn" title="View" onClick={onView}><Icon name="eye" size={16} /></button>}
      {onPrint && <button className="icon-btn" title="Print" onClick={onPrint}><Icon name="print" size={16} /></button>}
      {onEdit && <button className="icon-btn" title="Edit" onClick={onEdit}><Icon name="edit" size={16} /></button>}
      {onDelete && <button className="icon-btn danger" title="Delete" onClick={onDelete}><Icon name="trash" size={16} /></button>}
    </div>
  );
}

export async function confirmDelete(what: string, action: () => void, extra?: string) {
  const ok = await confirmDialog({ title: 'Delete this record?', message: <>You are about to delete <b>{what}</b>.{extra ? ' ' + extra : ''} This cannot be undone.</>, confirmLabel: 'Yes, delete', danger: true });
  if (!ok) return;
  try { action(); toast('Deleted successfully.'); } catch (e) { toastError(e); }
}

import { useRef, useState } from 'react';
import { AccessControl } from './AccessControl';
import { Navigate, useParams, useSearchParams } from 'react-router-dom';
import { PageHeader, Card, Field, FormGrid, Input, NumInput, Select, Textarea, toast, toastError, confirmDialog, Badge } from '../components/ui';
import { MasterManager } from './MasterManager';
import { MASTERS } from '../core/masterdefs';
import { clearAll, exportAll, getSnapshotInfo, importAll, restorePrevious, saveSettings, summarizeBackup, useSettings, validateBackup, useDB, BackupFile } from '../core/store';
import { downloadFile } from '../core/export';
import { fmtDateTime } from '../core/format';
import { Icon } from '../components/Icon';
import { UsersPanel } from './Users';
import { canSeeTab, useAuth } from '../core/auth';
import type { Settings, TaxMode } from '../core/types';

const LIST_KEYS = ['suppliers', 'customers', 'brokers', 'jobWorkCompanies', 'products', 'onionTypes', 'godowns', 'units', 'categories', 'departments', 'divisions', 'paymentModes', 'expenseCategories', 'jobWorkTypes'];

/** One settings page per sidebar item (Suppliers, Units, Drop-down Lists, Users…). */
export default function Masters() {
  const { id = 'suppliers' } = useParams();
  const { me } = useAuth();
  if (!canSeeTab(me?.role, id)) return <div className="form-error" role="alert"><Icon name="alert" size={16} />Only an Administrator can open this page.</div>;
  if (LIST_KEYS.includes(id)) return <Navigate to={`/settings/lists?list=${id}`} replace />;
  if (id === 'lists') return <DropdownLists />;
  if (id === 'users') return <UsersPanel />;
  if (id === 'access') return <AccessControl />;
  if (id === 'backup') return <><PageHeader eyebrow="Settings" title="Backup & Data" /><BackupPanel /></>;
  if (id === 'company') return <><PageHeader eyebrow="Settings" title="Company & Billing" /><CompanyForm /><BagForm /><GstForm /></>;
  return <Navigate to="/settings/lists" replace />;
}

/** Every drop-down list in one place: pick a list on the left, edit it on the right. */
function DropdownLists() {
  const db = useDB();
  const [sp, setSp] = useSearchParams();
  const cur = LIST_KEYS.includes(sp.get('list') || '') ? sp.get('list')! : LIST_KEYS[0];
  return (
    <>
      <PageHeader eyebrow="Settings" title="Drop-down Lists" />
      <div className="lists-layout">
        <nav className="card lists-nav" aria-label="Lists">
          {LIST_KEYS.map((k) => (
            <button key={k} className={`lists-nav-item ${k === cur ? 'on' : ''}`} onClick={() => setSp({ list: k })}>
              <span className="strong">{MASTERS[k].title}<i>{(db[MASTERS[k].coll] as unknown[]).length}</i></span>
            </button>
          ))}
        </nav>
        <div className="card lists-body">
          <div className="card-head"><h3 style={{ margin: 0 }}>{MASTERS[cur].title}</h3></div>
          <div className="card-nopad"><MasterManager key={cur} master={cur} /></div>
        </div>
      </div>
    </>
  );
}

function CompanyForm() {
  const s = useSettings();
  const [c, setC] = useState({ ...s.company });
  const set = (k: keyof Settings['company'], v: string) => setC((p) => ({ ...p, [k]: v }));
  return (
    <Card title="Company Information" actions={<button className="btn btn-primary btn-sm" onClick={() => { if (!c.name.trim()) return toast('Company name is required.', 'error'); saveSettings({ company: c }); toast('Company information saved.'); }}>Save</button>}>
      <p className="muted" style={{ marginTop: 0 }}>This appears on all invoices, vouchers and reports.</p>
      <FormGrid cols={3}>
        <Field label="Company Name" required><Input value={c.name} onChange={(v) => set('name', v)} /></Field>
        <Field label="Tagline"><Input value={c.tagline} onChange={(v) => set('tagline', v)} /></Field>
        <Field label="Mobile"><Input value={c.mobile} onChange={(v) => set('mobile', v)} /></Field>
        <Field label="Address" span={2}><Input value={c.address} onChange={(v) => set('address', v)} /></Field>
        <Field label="City"><Input value={c.city} onChange={(v) => set('city', v)} /></Field>
        <Field label="State"><Input value={c.state} onChange={(v) => set('state', v)} /></Field>
        <Field label="Email"><Input value={c.email} onChange={(v) => set('email', v)} /></Field>
        <Field label="GST Number"><Input value={c.gstin} onChange={(v) => set('gstin', v)} /></Field>
        <Field label="PAN"><Input value={c.pan} onChange={(v) => set('pan', v)} /></Field>
        <Field label="Bank Details (shown on invoices)" span={3}><Textarea value={c.bankDetails} onChange={(v) => set('bankDetails', v)} placeholder="Bank name, account number, IFSC" /></Field>
      </FormGrid>
    </Card>
  );
}

function BagForm() {
  const s = useSettings(); const db = useDB();
  const [w, setW] = useState<string | number>(s.bag.defaultWeightKg);
  return (
    <Card title="Bag Configuration" actions={<button className="btn btn-primary btn-sm" onClick={() => { const n = Number(w); if (!(n > 0)) return toast('Enter a bag weight more than zero.', 'error'); saveSettings({ bag: { defaultWeightKg: n } }); toast('Bag configuration saved.'); }}>Save</button>}>
      <p className="muted" style={{ marginTop: 0 }}>The default weight of one bag. It is filled in automatically on Onion Purchase and Processing Batch forms, and can be changed on any single entry. Changing it here never alters entries already saved.</p>
      <FormGrid cols={3}>
        <Field label="Default Bag Weight (KG)" required hint="Used when a product has no bag weight of its own"><NumInput value={w} onChange={setW} /></Field>
      </FormGrid>
      <p className="hint">To use a different weight for one product (for example Garlic), open it under Products or Onion Types and fill <b>Default Bag Weight (KG)</b>. Products with their own weight: {db.products.filter((p) => p.defaultBagWeightKg).map((p) => `${p.name} (${p.defaultBagWeightKg} KG)`).join(', ') || 'none yet'}.</p>
    </Card>
  );
}

function GstForm() {
  const s = useSettings();
  const [g, setG] = useState({ ...s.gst });
  const [inv, setInv] = useState({ ...s.invoice, prefixes: { ...s.invoice.prefixes } });
  const prefixLabels: Record<string, string> = { purchase: 'Purchase (old)', onionPurchase: 'Onion Purchase', fgPurchase: 'Finished Goods Purchase', batch: 'Processing Batch', transfer: 'Stock Transfer', brokerage: 'Brokerage', salesOrder: 'Sales Order', invoice: 'Sales Invoice', salesReturn: 'Sales Return', jobGiven: 'Job Work Given', jobReceived: 'Job Work Received', payment: 'Payment Voucher', receipt: 'Payment Receipt', expense: 'Expense', cheque: 'Cheque' };
  return (
    <>
      <Card title="GST Settings" actions={<button className="btn btn-primary btn-sm" onClick={() => { saveSettings({ gst: { ...g, defaultRate: Number(g.defaultRate) || 0 } }); toast('GST settings saved.'); }}>Save</button>}>
        <FormGrid cols={3}>
          <Field label="Use GST on sales invoices?"><Select value={g.enabled ? 'yes' : 'no'} onChange={(v) => setG({ ...g, enabled: v === 'yes' })} options={[{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }]} placeholder="Select" /></Field>
          <Field label="Default tax type"><Select value={g.defaultMode} onChange={(v) => setG({ ...g, defaultMode: v as TaxMode })} options={[{ value: 'none', label: 'No tax' }, { value: 'gst', label: 'GST (CGST + SGST)' }, { value: 'igst', label: 'IGST' }]} placeholder="Select" /></Field>
          <Field label="Default tax rate (%)"><NumInput value={g.defaultRate} onChange={(v) => setG({ ...g, defaultRate: v as any })} /></Field>
        </FormGrid>
        <p className="hint">These are only defaults. You can change tax type and rate on every invoice.</p>
      </Card>
      <Card title="Invoice Numbering & Notes" actions={<button className="btn btn-primary btn-sm" onClick={() => { saveSettings({ invoice: inv }); toast('Invoice settings saved.'); }}>Save</button>}>
        <p className="muted" style={{ marginTop: 0 }}>Numbers are created automatically, for example <b>{inv.prefixes.invoice || 'INV'}-0001</b>. Changing a prefix affects new numbers only.</p>
        <FormGrid cols={4}>
          {Object.keys(prefixLabels).map((k) => <Field key={k} label={prefixLabels[k] + ' prefix'}><Input value={inv.prefixes[k] || ''} onChange={(v) => setInv({ ...inv, prefixes: { ...inv.prefixes, [k]: v.toUpperCase().replace(/[^A-Z0-9]/g, '') } })} /></Field>)}
        </FormGrid>
        <div style={{ height: 14 }} />
        <FormGrid cols={2}>
          <Field label="Terms & conditions (printed on invoices)"><Textarea value={inv.terms} onChange={(v) => setInv({ ...inv, terms: v })} /></Field>
          <Field label="Invoice footer message"><Textarea value={inv.footer} onChange={(v) => setInv({ ...inv, footer: v })} /></Field>
        </FormGrid>
      </Card>
    </>
  );
}

function BackupPanel() {
  const s = useSettings(); const db = useDB();
  const fileRef = useRef<HTMLInputElement>(null);
  const [, bump] = useState(0);
  const snap = getSnapshotInfo();
  const records = Object.values(db).reduce((a, v) => a + (v as unknown[]).length, 0);
  const doExport = () => {
    const f = exportAll(true);
    downloadFile(`RAM-FOODS-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(f, null, 2), 'application/json');
    toast('Backup downloaded. Keep the file in a safe place.');
  };
  const onFile = async (file?: File) => {
    if (!file) return;
    let parsed: any;
    try { parsed = JSON.parse(await file.text()); } catch { return toast('This file could not be read. Please choose a RAM FOODS backup (.json) file.', 'error'); }
    const err = validateBackup(parsed);
    if (err) return toast(err, 'error');
    const sum = summarizeBackup(parsed as BackupFile);
    const ok = await confirmDialog({
      title: 'Import this backup?',
      message: <>This backup was created on <b>{fmtDateTime(sum.exportedAt)}</b> and has <b>{sum.total}</b> records. It will <b>replace all current data</b>. A safety copy of your current data is saved first, so you can undo with "Restore Previous Backup".</>,
      confirmLabel: 'Import & Replace', danger: true,
    });
    if (!ok) return;
    try { importAll(parsed); toast('Backup imported successfully.'); } catch (e) { toastError(e); }
    bump((x) => x + 1);
  };
  return (
    <div className="grid-2">
      <Card title="Backup (Save a copy of your data)">
        <p className="muted" style={{ marginTop: 0 }}>All your data is stored in this browser. Download a backup regularly and keep it safe.</p>
        <div className="summary-row"><div className="summary-item"><span>Last backup downloaded</span><b>{s.lastExportAt ? fmtDateTime(s.lastExportAt) : 'Never'}</b></div><div className="summary-item blue"><span>Records saved</span><b>{records}</b></div></div>
        <button className="btn btn-primary" onClick={doExport}><Icon name="download" size={16} />Export Full Data Backup (JSON)</button>
      </Card>
      <Card title="Restore">
        <p className="muted" style={{ marginTop: 0 }}>Import a backup file to restore data. The file is checked before anything is replaced.</p>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn btn-outline" onClick={() => fileRef.current?.click()}><Icon name="upload" size={16} />Import Data Backup (JSON)</button>
          <button className="btn btn-ghost" disabled={!snap} onClick={async () => {
            if (!await confirmDialog({ title: 'Restore previous backup?', message: <>This returns your data to how it was on <b>{fmtDateTime(snap!.createdAt)}</b> ({snap!.reason}). Your current data is kept as a new safety copy.</>, confirmLabel: 'Restore', danger: true })) return;
            try { restorePrevious(); toast('Previous backup restored.'); } catch (e) { toastError(e); } bump((x) => x + 1);
          }}><Icon name="undo" size={16} />Restore Previous Backup</button>
        </div>
        <p className="hint" style={{ marginTop: 10 }}>{snap ? <>Safety copy available from {fmtDateTime(snap.createdAt)} — <Badge tone="gray">{snap.reason}</Badge></> : 'No safety copy yet. One is created automatically each day and before every import.'}</p>
      </Card>
      <Card title="Clear All Application Data" className="danger-card">
        <p className="muted" style={{ marginTop: 0 }}>Removes all business records (purchases, sales, stock, payments…). Masters return to the starting list. A safety copy is saved first.</p>
        <button className="btn btn-danger" onClick={async () => {
          if (!await confirmDialog({ title: 'Clear ALL data?', message: <>This deletes <b>all {records} records</b> from this browser. Download a backup first if you may need them. You can still undo once using "Restore Previous Backup".</>, confirmLabel: 'Clear Everything', danger: true, requireText: 'DELETE' })) return;
          try { clearAll(); toast('All data cleared.'); } catch (e) { toastError(e); }
        }}><Icon name="trash" size={16} />Clear All Data</button>
      </Card>
    </div>
  );
}

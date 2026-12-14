import { useState } from 'react';
import { useDB, save, list } from '../core/store';
import { MASTERS, FieldDef, MasterDef } from '../core/masterdefs';
import { DataTable, Column } from '../components/DataTable';
import { Field, FormGrid, Input, Modal, NumInput, RowActions, Select, Textarea, confirmDelete, toast, toastError } from '../components/ui';
import { deleteMaster } from '../core/services';
import { Icon } from '../components/Icon';
import type { DB } from '../core/types';
import { useOpenNew } from '../components/Layout';

export function MasterForm({ def, record, onClose, onSaved }: { def: MasterDef; record?: any; onClose: () => void; onSaved?: (r: any) => void }) {
  const db = useDB();
  const [f, setF] = useState<Record<string, any>>(() => record ? { ...record } : { ...(def.defaults || {}) });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (k: string, v: any) => setF((p) => ({ ...p, [k]: v }));
  const submit = () => {
    const e: Record<string, string> = {};
    def.fields.forEach((fd) => { if (fd.required && !String(f[fd.key] ?? '').trim()) e[fd.key] = 'This field is required'; });
    const nm = String(f.name || '').trim().toLowerCase();
    if (nm && (list(def.coll) as any[]).some((r) => r.id !== f.id && String(r.name).trim().toLowerCase() === nm && (def.coll !== 'products' || r.categoryId === f.categoryId || def.title === 'Onion Types'))) e.name = 'This name already exists';
    if (f.mobile && !/^[0-9+\-\s]{7,15}$/.test(String(f.mobile))) e.mobile = 'Enter a valid mobile number';
    if (def.coll === 'units' && !(Number(f.toKg) > 0)) e.toKg = 'Must be above zero';
    setErrors(e);
    if (Object.keys(e).length) return;
    const data: Record<string, any> = { ...f };
    def.fields.forEach((fd) => { if (fd.type === 'number') data[fd.key] = f[fd.key] === '' || f[fd.key] === undefined ? undefined : Number(f[fd.key]); });
    if (def.title === 'Onion Types' && !data.categoryId) data.categoryId = db.categories.find((c) => c.kind === 'raw')?.id;
    try { const r = save(def.coll as any, data as any); toast(`${def.singular} saved.`); onSaved?.(r); onClose(); } catch (err) { toastError(err); }
  };
  const render = (fd: FieldDef) => {
    const v = f[fd.key] ?? '';
    if (fd.type === 'select') return <Select value={String(v)} onChange={(x) => set(fd.key, x)} options={fd.options!(db)} />;
    if (fd.type === 'number') return <NumInput value={v} onChange={(x) => set(fd.key, x)} />;
    if (fd.type === 'textarea') return <Textarea value={String(v)} onChange={(x) => set(fd.key, x)} />;
    return <Input value={String(v)} onChange={(x) => set(fd.key, x)} placeholder={fd.placeholder} type={fd.type === 'tel' ? 'tel' : 'text'} autoFocus={fd.key === 'name'} />;
  };
  return (
    <Modal title={`${record ? 'Edit' : 'Add'} ${def.singular}`} size={def.fields.length > 4 ? 'md' : 'sm'} onClose={onClose}
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={submit}>Save {def.singular}</button></>}>
      <FormGrid cols={def.fields.length > 4 ? 3 : 2}>
        {def.fields.map((fd) => <Field key={fd.key} label={fd.label} required={fd.required} error={errors[fd.key]} hint={fd.hint} span={fd.span}>{render(fd)}</Field>)}
      </FormGrid>
    </Modal>
  );
}

const display = (db: DB, fd: FieldDef, r: any): string => {
  const v = r[fd.key];
  if (v === undefined || v === null || v === '') return '—';
  if (fd.type === 'select') return fd.options!(db).find((o) => o.value === String(v))?.label || String(v);
  return String(v);
};

export function MasterManager({ master, extraColumns, canAdd = true }: { master: string; extraColumns?: Column<any>[]; canAdd?: boolean }) {
  const db = useDB();
  const def = MASTERS[master];
  const [editing, setEditing] = useState<any | null | undefined>(undefined);
  useOpenNew(() => canAdd && setEditing(null));
  const rows = (db[def.coll] as any[]).filter((r) => (def.filter ? def.filter(r, db) : true));
  const cols: Column<any>[] = [
    ...def.fields.filter((f) => f.type !== 'textarea' && f.key !== 'remarks').map((fd): Column<any> => ({ header: fd.label.replace(' (optional)', ''), text: (r) => display(db, fd, r) })),
    ...(extraColumns || []),
    { header: '', noExport: true, noSort: true, width: 90, render: (r) => <RowActions onEdit={() => setEditing(r)} onDelete={() => confirmDelete(r.name, () => deleteMaster(def.coll, r.id))} /> },
  ];
  return (
    <>
      {def.help && <div className="info-box">{def.help}</div>}
      <DataTable rows={rows} columns={cols} exportName={def.title} title={def.title} emptyTitle={`No ${def.title.toLowerCase()} yet`} emptyText={`Add your first ${def.singular.toLowerCase()} to get started.`}
        emptyAction={canAdd ? <button className="btn btn-primary" onClick={() => setEditing(null)}><Icon name="plus" size={16} />Add {def.singular}</button> : undefined}
        toolbar={canAdd ? <button className="btn btn-primary btn-sm" onClick={() => setEditing(null)}><Icon name="plus" size={16} />Add {def.singular}</button> : undefined} onRowClick={(r) => setEditing(r)} />
      {editing !== undefined && <MasterForm def={def} record={editing || undefined} onClose={() => setEditing(undefined)} />}
    </>
  );
}

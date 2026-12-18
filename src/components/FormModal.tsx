import { ReactNode, useState } from 'react';
import { Modal, toast } from './ui';
import { errMsg } from '../core/services';
import { Icon } from './Icon';

/** Wraps a form: shows errors clearly, blocks double-clicks, closes and shows a message on success. */
export function FormModal({ title, onClose, onSubmit, size = 'lg', submitLabel = 'Save', children, extraFooter }: {
  title: string; onClose: () => void; onSubmit: () => string | void; size?: 'sm' | 'md' | 'lg' | 'xl'; submitLabel?: string; children: ReactNode; extraFooter?: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = () => {
    if (busy) return;
    setBusy(true); setErr('');
    try { const msg = onSubmit(); toast(msg || 'Saved successfully.'); onClose(); }
    catch (e) { setErr(errMsg(e)); setBusy(false); const el = document.querySelector('.modal-body'); el?.scrollTo({ top: 0, behavior: 'smooth' }); }
  };
  return (
    <Modal page title={title} size={size} onClose={onClose}
      footer={<>{extraFooter}<button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy} onClick={go}>{submitLabel}</button></>}>
      {err && <div className="form-error" role="alert"><Icon name="alert" size={18} /><span>{err}</span></div>}
      {children}
    </Modal>
  );
}

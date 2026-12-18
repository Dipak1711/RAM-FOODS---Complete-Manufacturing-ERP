import { useDB } from '../core/store';
import { payChannel } from '../core/paymode';
import { Field, Input } from './ui';

/** Extra payment fields that change with the selected payment mode: nothing for cash, cheque no. + date for cheque, UTR for bank transfer / UPI. */
export function PaymentDetails({ modeId, reference, onReference, chequeDate, onChequeDate, required }: {
  modeId?: string; reference: string; onReference: (v: string) => void; chequeDate?: string; onChequeDate?: (v: string) => void; required?: boolean;
}) {
  const db = useDB();
  const c = payChannel(db.paymentModes, modeId);
  if (c === 'cheque') return (
    <>
      <Field label="Cheque Number" required={required}><Input value={reference} onChange={onReference} placeholder="6-digit cheque no." /></Field>
      {onChequeDate && <Field label="Cheque Date"><Input type="date" value={chequeDate || ''} onChange={onChequeDate} /></Field>}
    </>
  );
  if (c === 'transfer') return <Field label="UTR / Transaction No." required={required}><Input value={reference} onChange={onReference} placeholder="Bank reference number" /></Field>;
  return null;
}

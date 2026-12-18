import type { PaymentMode } from './types';

export type PayChannel = 'cash' | 'cheque' | 'transfer';
/** Modes are user-editable, so the channel is worked out from the mode's name and "goes through" type. */
export function payChannel(modes: PaymentMode[], modeId?: string): PayChannel {
  const m = modes.find((x) => x.id === modeId);
  if (!m) return 'cash';
  if (/cheque|check|chq/i.test(m.name)) return 'cheque';
  return m.kind === 'Bank' ? 'transfer' : 'cash';
}
export const refLabel = (c: PayChannel) => (c === 'cheque' ? 'Cheque No.' : c === 'transfer' ? 'UTR / Transaction No.' : 'Reference');
/** Message when a payment is entered but the detail for its mode is missing. */
export function missingPayDetail(c: PayChannel, ref?: string): string | null {
  if (c === 'cheque' && !ref?.trim()) return 'Please enter the cheque number.';
  if (c === 'transfer' && !ref?.trim()) return 'Please enter the UTR / transaction number.';
  return null;
}

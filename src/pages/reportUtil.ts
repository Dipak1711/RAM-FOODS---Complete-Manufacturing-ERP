export { round2, round3, fmtDate } from '../core/format';
import { round2 } from '../core/format';
export const yieldPctSafe = (out: number, input: number) => (input > 0 ? round2((out / input) * 100) : 0);

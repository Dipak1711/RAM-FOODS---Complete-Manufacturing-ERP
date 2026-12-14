import { Field, Input, Select, Opt } from './ui';

export interface DateRangeValue { from: string; to: string }
export const inRange = (d: string, r: DateRangeValue) => (!r.from || d >= r.from) && (!r.to || d <= r.to);
export function DateRange({ value, onChange }: { value: DateRangeValue; onChange: (v: DateRangeValue) => void }) {
  return (
    <>
      <div className="inline-f"><label>From</label><input className="input small" type="date" value={value.from} onChange={(e) => onChange({ ...value, from: e.target.value })} /></div>
      <div className="inline-f"><label>To</label><input className="input small" type="date" value={value.to} onChange={(e) => onChange({ ...value, to: e.target.value })} /></div>
    </>
  );
}
export function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: Opt[] }) {
  return (
    <div className="inline-f"><label>{label}</label>
      <select className="input small" value={value} onChange={(e) => onChange(e.target.value)}><option value="">All</option>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></div>
  );
}
export { Field, Input, Select };

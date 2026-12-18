import { ReactNode, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useDB } from '../core/store';
import { Acct, BANK_ID, CASH_ID, GROUP_NAMES, GROUP_NATURE, Txn, VOUCHER_LABEL, accountList, balances, buildTxns, drCr, entriesFor, isBankGroup, isCashGroup, profitOf, synth, useFy } from '../core/acct';
import { deleteLedgerAccount, deleteVoucher, saveLedgerAccount, saveVoucher } from '../core/acctservices';
import { fmtDate, inr, num, round2, todayStr } from '../core/format';
import { confirmDelete, toast, toastError } from '../components/ui';
import { Icon } from '../components/Icon';
import { useOpenNew } from '../components/Layout';
import { GroupedBars } from '../components/Charts';
import { AccSelect, Bal, BCol, BTable, Btn, Crumbs, FL, Pills, Title, VCard } from '../components/BalUI';
import { companyHeader, esc, exportExcel, printHtml, reportHtml, wrapDoc } from '../core/export';
import type { Voucher, VoucherType } from '../core/types';

/* ---------- shared bits ---------- */
function useAcc(exclude?: string) {
  const db = useDB();
  const accts = useMemo(() => accountList(db), [db]);
  const txns = useMemo(() => buildTxns(db), [db]);
  const fyv = useFy(txns);
  const bal = useMemo(() => balances(accts, exclude ? txns.filter((t) => t.id !== exclude) : txns, fyv.fy), [accts, txns, fyv.fy, exclude]);
  const name = (id: string | null) => accts.find((a) => a.id === id)?.name || '—';
  return { db, accts, txns, bal, name, ...fyv };
}
function FySelector() {
  const { fy, fys, setFy } = useAcc();
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <span style={{ fontSize: 12, color: 'var(--bm)', fontWeight: 600 }}>Financial Year</span>
      <select className="bin" style={{ width: 'auto', padding: '8px 12px', fontSize: 13 }} value={fy.startYear} onChange={(e) => setFy(+e.target.value)}>{fys.map((f) => <option key={f.startYear} value={f.startYear}>{f.label}</option>)}</select>
    </div>
  );
}
const Dr = ({ n }: { n: number }) => { const { abs, type } = drCr(n); return <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>₹ {abs.toLocaleString('en-IN', { minimumFractionDigits: 2 })}<span className={`tag ${type === 'Dr' ? 'dr' : 'cr'}`}>{type}</span></span>; };
const rs = (n: number) => `₹ ${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const inFy = (t: Txn, fy: { start: string; end: string }) => t.date >= fy.start && t.date <= fy.end;
const dmy = (d: string) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
const ACC = { label: 'Accounting', to: '/accounting' };
const VOU = { label: 'Account Vouchers', to: '/accounting/vouchers' };
const REP = { label: 'Accounting Report', to: '/accounting/report' };

/* ---------- Dashboard ---------- */
export function AccountingDashboard() {
  const { accts, txns, bal, fy } = useAcc();
  const nav = useNavigate();
  const sum = (ids: string[]) => ids.reduce((s, id) => s + (bal.get(id)?.closing || 0), 0);
  const debtors = accts.filter((a) => a.group === 'Sundry Debtors' && bal.get(a.id)!.closing > 0.005);
  const creditors = accts.filter((a) => a.group === 'Sundry Creditors' && bal.get(a.id)!.closing < -0.005);
  const recv = debtors.reduce((s, a) => s + bal.get(a.id)!.closing, 0), pay = creditors.reduce((s, a) => s - bal.get(a.id)!.closing, 0);
  const p = profitOf(accts, txns, fy.start, fy.end);
  const cashIds = accts.filter((a) => isCashGroup(a.group)).map((a) => a.id), bankIds = accts.filter((a) => isBankGroup(a.group)).map((a) => a.id);
  const fyTx = txns.filter((t) => inFy(t, fy));
  const months = Array.from({ length: 12 }, (_, i) => { const y = fy.startYear + (i + 3 >= 12 ? 1 : 0), m = ((i + 3) % 12) + 1; return `${y}-${String(m).padStart(2, '0')}`; });
  const lbl = months.map((m) => new Date(m + '-01').toLocaleDateString('en-IN', { month: 'short' }));
  const grp = new Map(accts.map((a) => [a.id, GROUP_NATURE[a.group]]));
  const inc = months.map(() => 0), exp = months.map(() => 0), rec = months.map(() => 0), payv = months.map(() => 0), jv = months.map(() => 0);
  for (const t of fyTx) {
    const k = months.indexOf(t.date.slice(0, 7)); if (k < 0) continue;
    for (const l of t.lines) { const n = l.accountId ? grp.get(l.accountId) : undefined; if (l.synth === 'sales') inc[k] += l.cr; else if (l.synth === 'purchase') exp[k] += l.dr; else if (n === 'income') inc[k] += l.cr - l.dr; else if (n === 'expense') exp[k] += l.dr - l.cr; }
    if (/Receipt/.test(t.label)) rec[k]++; else if (/Payment/.test(t.label)) payv[k]++; else if (t.label === 'Journal Voucher') jv[k]++;
  }
  let cashIn = 0, bankIn = 0;
  for (const t of fyTx) if (/Receipt/.test(t.label)) for (const l of t.lines) { if (l.accountId && cashIds.includes(l.accountId)) cashIn += l.dr; if (l.accountId && bankIds.includes(l.accountId)) bankIn += l.dr; }
  const tot = cashIn + bankIn || 1;
  const STATS: { l: string; v: string; i: string; c: string; to?: string }[] = [
    { l: 'Cash in Hand', v: inr(sum(cashIds), 0), i: 'rupee', c: 'c-org', to: '/accounting/cash-book' }, { l: 'Bank Balance', v: inr(sum(bankIds), 0), i: 'database', c: 'c-blu', to: '/accounting/bank-book' },
    { l: 'Receivable', v: inr(recv, 0), i: 'wallet', c: 'c-emr', to: '/accounting/receivable' }, { l: 'Payable', v: inr(pay, 0), i: 'wallet', c: 'c-red', to: '/accounting/payable' },
    { l: 'Sales', v: inr(p.sales, 0), i: 'tag', c: 'c-sky' }, { l: 'Purchases', v: inr(p.purchase, 0), i: 'cart', c: 'c-vio' },
    { l: 'Expenses', v: inr(p.expense, 0), i: 'receipt', c: 'c-amb' }, { l: p.net >= 0 ? 'Net Profit' : 'Net Loss', v: inr(Math.abs(p.net), 0), i: 'chart', c: p.net >= 0 ? 'c-emr' : 'c-red', to: '/accounting/profit-loss' },
  ];
  const recent = fyTx.slice(-8).reverse();
  return (
    <Bal>
      <Crumbs items={[{ label: 'Accounting' }, { label: 'Accounting Dashboard' }]} />
      <Title title="Accounting Dashboard">
        <FySelector /><Btn kind="pri" icon="file" onClick={() => nav('/accounting/vouchers')}>View All Vouchers</Btn>
      </Title>
      <div className="stats">
        {STATS.map((s) => <div key={s.l} className={`st ${s.to ? 'click' : ''}`} onClick={() => s.to && nav(s.to)}><div className={`ib ${s.c}`}><Icon name={s.i} size={16} /></div><div><div className="sl">{s.l}</div><div className="sv">{s.v}</div></div></div>)}
      </div>
      <div className="g2">
        <div className="pbox"><h3>Income vs Expense Trend</h3><p className="s">Month-wise income and expenditure for FY {fy.label}</p>
          <GroupedBars labels={lbl} series={[{ name: 'Income', color: '#16a34a', values: inc }, { name: 'Expense', color: '#dc2626', values: exp }]} /></div>
        <div className="pbox"><h3>Collection by Mode</h3><p className="s">Cash vs Bank receipts, FY {fy.label}</p>
          {[['Cash', cashIn, '#f97316'], ['Bank', bankIn, '#2563eb']].map(([m, a, c]) => (
            <div key={m as string} style={{ marginBottom: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}><b>{m}</b><span>{Math.round(((a as number) / tot) * 100)}% · {inr(a as number, 0)}</span></div>
              <div className="stbar"><i style={{ width: `${((a as number) / tot) * 100}%`, background: c as string }} /></div>
            </div>))}
        </div>
      </div>
      <div className="g2">
        <div className="pbox"><h3>Voucher Activity</h3><p className="s">Receipts, payments and journal entries by month</p>
          <GroupedBars labels={lbl} fmt={(n) => String(Math.round(n))} series={[{ name: 'Receipts', color: '#16a34a', values: rec }, { name: 'Payments', color: '#dc2626', values: payv }, { name: 'Journals', color: '#3b82f6', values: jv }]} /></div>
        <div className="pbox"><h3>Recent Transactions</h3><p className="s">Latest entries this year</p>
          {recent.length === 0 && <p style={{ fontSize: 12, color: 'var(--bm)' }}>Nothing recorded in this financial year yet.</p>}
          {recent.map((t) => <div key={t.id} className="bsrow"><span><b>{t.label}</b> {t.no}<br /><small style={{ color: 'var(--bm)' }}>{dmy(t.date)}</small></span><b>{inr(t.amount)}</b></div>)}
        </div>
      </div>
    </Bal>
  );
}

/* ---------- Voucher hub / report hub ---------- */
export function VoucherHub() {
  return (
    <Bal>
      <Crumbs items={[{ label: 'Accounting' }, { label: 'Account Vouchers' }]} />
      <Title title="Account Vouchers"><FySelector /></Title>
      <div className="sect">Accounts & Billing</div>
      <div className="vgrid">
        <VCard title="Account" text="View all ledger accounts and add a new account." icon="users" tone="c-ind" to="/accounting/accounts" link="View Accounts" />
        <VCard title="Ledger" text="Pick an account and see its full statement — opening balance, every entry and running closing balance." icon="database" tone="c-cya" to="/accounting/ledger" link="View Ledger" />
        <VCard title="Sales Bill" text="Customer bills recorded under Sales Management." icon="tag" tone="c-sky" to="/sales/invoices" link="View Sales Bills" />
        <VCard title="Purchase Bill" text="Supplier bills recorded under Purchase Management." icon="cart" tone="c-emr" to="/purchase/invoices" link="View Purchase Bills" />
      </div>
      <div className="sect">Payments & Receipts</div>
      <div className="vgrid">
        {VTYPES.slice(0, 4).map((v) => <VCard key={v.slug} title={v.label} text={v.text} icon={v.icon} tone={v.tone} to={`/accounting/vouchers/${v.slug}`} link={`Create ${v.label}`} />)}
      </div>
      <div className="sect">Cash & Journal Vouchers</div>
      <div className="vgrid">
        {VTYPES.slice(4).map((v) => <VCard key={v.slug} title={v.label} text={v.text} icon={v.icon} tone={v.tone} to={`/accounting/vouchers/${v.slug}`} link={`Create ${v.label}`} />)}
      </div>
      <p className="note"><b>Note:</b> All voucher data is saved, and after saving you can view, edit or print the voucher. Sales, purchases, payments and expenses entered elsewhere post to the ledger automatically.</p>
    </Bal>
  );
}
export function ReportHub() {
  return (
    <Bal>
      <Crumbs items={[{ label: 'Accounting' }, { label: 'Accounting Report' }]} />
      <Title title="Accounting Report"><FySelector /></Title>
      <div className="vgrid" style={{ gridTemplateColumns: 'repeat(3,minmax(0,1fr))' }}>
        <VCard title="Day Book" text="Pick a date and see every transaction recorded that day, with Debit and Credit side by side." icon="receipt" tone="c-amb" to="/accounting/day-book" link="View Day Book" />
        <VCard title="Cash Book" text="Cash receipts and payments for a date with opening and closing balance." icon="rupee" tone="c-org" to="/accounting/cash-book" link="View Cash Book" />
        <VCard title="Bank Book" text="Bank receipts and payments for a date with opening and closing balance." icon="database" tone="c-blu" to="/accounting/bank-book" link="View Bank Book" />
        <VCard title="Receivable" text="Every account that owes you money — all outstanding Debit balances in one place." icon="wallet" tone="c-emr" to="/accounting/receivable" link="View Receivable" />
        <VCard title="Payable" text="Every account you owe money to — all outstanding Credit balances in one place." icon="wallet" tone="c-red" to="/accounting/payable" link="View Payable" />
        <VCard title="Balance Sheet" text="Assets vs. Liabilities & Capital from every account's closing balance, with Net Profit/Loss and a balance check." icon="chart" tone="c-ind" to="/accounting/balance-sheet" link="View Balance Sheet" />
        <VCard title="Profit & Loss Account" text="Gross Profit from Trading, then Indirect Income vs Expense down to Net Profit." icon="chart" tone="c-amb" to="/accounting/profit-loss" link="View Profit & Loss Account" />
      </div>
    </Bal>
  );
}

/* ---------- Accounts ---------- */
export function AccountsPage() {
  const { accts } = useAcc();
  const nav = useNavigate();
  const [tab, setTab] = useState('all');
  useOpenNew(() => nav('/accounting/accounts/new'));
  const rows = accts.filter((a) => tab === 'all' || (tab === 'party' ? a.kind === 'party' : a.kind !== 'party'));
  const cols: BCol<Acct>[] = [
    { h: 'Account Name', cell: (a) => <b>{a.name}</b>, text: (a) => a.name }, { h: 'Group Name', cell: (a) => a.group, text: (a) => a.group },
    { h: 'Opening Balance', cell: (a) => <Dr n={a.opening} /> }, { h: 'Mobile No.', cell: (a) => a.mobile || '—', text: (a) => a.mobile || '' },
    { h: 'City', cell: (a) => a.city || '—', text: (a) => a.city || '' }, { h: 'State', cell: (a) => a.state || '—' }, { h: 'GSTIN No.', cell: (a) => a.gstin || '—', text: (a) => a.gstin || '' },
    { h: 'Actions', cell: (a) => <Pills onView={() => (a.kind === 'manual' ? nav(`/accounting/accounts/${a.id}?mode=view`) : nav(`/accounting/ledger?acc=${encodeURIComponent(a.id)}`))}
      onEdit={a.kind === 'manual' ? () => nav(`/accounting/accounts/${a.id}?mode=edit`) : undefined}
      onDelete={a.kind === 'manual' ? () => confirmDelete(a.name, () => { try { deleteLedgerAccount(a.id); } catch (e) { toastError(e); } }) : undefined} /> },
  ];
  return (
    <Bal>
      <Crumbs items={[ACC, VOU, { label: 'Accounts' }]} />
      <Title title="Accounts"><Btn kind="pri" icon="plus" onClick={() => nav('/accounting/accounts/new')}>Add Account</Btn></Title>
      <BTable rows={rows} cols={cols} noun="accounts" search="Search by account name, group or mobile…" empty="No accounts found."
        extra={<div className="btabs">{[['all', 'All Accounts'], ['party', 'Customer & Party Accounts'], ['other', 'Other Accounts']].map(([id, l]) => <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{l}</button>)}</div>} />
      <p className="note">Customers, suppliers, brokers and job-work companies come from Masters automatically. Add everything else here (bank, capital, loans, assets…).</p>
    </Bal>
  );
}
export function AccountEditor() {
  const { id } = useParams(); const [sp] = useSearchParams(); const nav = useNavigate();
  const { accts } = useAcc();
  const rec = id && id !== 'new' ? accts.find((a) => a.id === id && a.kind === 'manual') : undefined;
  const [mode, setMode] = useState(rec ? sp.get('mode') || 'view' : 'new');
  const view = mode === 'view';
  const [n, setN] = useState(rec?.name || ''); const [group, setGroup] = useState(rec?.group || '');
  const [ob, setOb] = useState(rec ? String(Math.abs(rec.opening) || '') : ''); const [side, setSide] = useState<'Dr' | 'Cr'>(rec && rec.opening < 0 ? 'Cr' : 'Dr');
  const [mobile, setMobile] = useState(rec?.mobile || ''); const [city, setCity] = useState(rec?.city || ''); const [state, setState] = useState(rec?.state || ''); const [gstin, setGstin] = useState(rec?.gstin || '');
  const back = () => nav('/accounting/accounts');
  const save = () => { try { saveLedgerAccount({ id: rec?.id, name: n, group, openingBalance: (side === 'Cr' ? -1 : 1) * num(ob), mobile, city, state, gstin }); toast('Account saved'); back(); } catch (e) { toastError(e); } };
  const T = view ? 'View Account' : rec ? 'Edit Account' : 'Add Account';
  if (id && id !== 'new' && !rec) return <Bal><Crumbs items={[ACC, VOU, { label: 'Accounts', to: '/accounting/accounts' }, { label: 'Not found' }]} /><p>This account was not found.</p></Bal>;
  return (
    <Bal>
      <Crumbs items={[ACC, VOU, { label: 'Accounts', to: '/accounting/accounts' }, { label: T }]} />
      <Title title={T}><Btn onClick={back}>← Back</Btn></Title>
      <div className="formcard">
        <div className="formbody" style={view ? { pointerEvents: 'none' } : undefined}>
          <div className="frow">
            <FL label="Account Name" req><input className="bin" value={n} onChange={(e) => setN(e.target.value)} /></FL>
            <FL label="Group Name" req><select className="bin" value={group} onChange={(e) => setGroup(e.target.value)}><option value="">Select group</option>{GROUP_NAMES.map((g) => <option key={g}>{g}</option>)}</select></FL>
            <div className="frow" style={{ gridTemplateColumns: '2fr 1fr', gap: 8 }}>
              <FL label="Opening Balance"><input className="bin" type="number" value={ob} onChange={(e) => setOb(e.target.value)} placeholder="0.00" /></FL>
              <FL label="Dr / Cr"><select className="bin" value={side} onChange={(e) => setSide(e.target.value as 'Dr' | 'Cr')}><option>Dr</option><option>Cr</option></select></FL>
            </div>
          </div>
          <div className="frow">
            <FL label="Mobile No."><input className="bin" value={mobile} onChange={(e) => setMobile(e.target.value)} /></FL>
            <FL label="City"><input className="bin" value={city} onChange={(e) => setCity(e.target.value)} /></FL>
            <FL label="State"><input className="bin" value={state} onChange={(e) => setState(e.target.value)} /></FL>
          </div>
          <div className="frow"><FL label="GSTIN No."><input className="bin" value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} /></FL></div>
        </div>
        <div className="formfoot">
          <Btn onClick={back}>Cancel</Btn>
          {view ? <Btn kind="org" icon="edit" onClick={() => setMode('edit')}>Edit</Btn> : <Btn kind="org" icon="check" onClick={save}>{rec ? 'Save Changes' : 'Save Account'}</Btn>}
        </div>
      </div>
    </Bal>
  );
}

/* ---------- Ledger ---------- */
export function LedgerPage() {
  const [sp] = useSearchParams();
  const acc = sp.get('acc');
  return acc ? <LedgerView id={acc} /> : <LedgerList />;
}
function LedgerList() {
  const { accts, bal } = useAcc();
  const nav = useNavigate();
  const [grp, setGrp] = useState('');
  const rows = accts.filter((a) => !grp || a.group === grp).map((a) => ({ ...a, b: bal.get(a.id)! }));
  const cols: BCol<(typeof rows)[number]>[] = [
    { h: 'Account', cell: (a) => <b>{a.name}</b>, text: (a) => a.name }, { h: 'Group', cell: (a) => a.group, text: (a) => a.group },
    { h: 'Opening', r: true, cell: (a) => <Dr n={a.b.opening} /> }, { h: 'Debit', r: true, cell: (a) => rs(a.b.dr) }, { h: 'Credit', r: true, cell: (a) => rs(a.b.cr) },
    { h: 'Closing', r: true, cell: (a) => <Dr n={a.b.closing} /> },
    { h: 'Actions', cell: (a) => <Pills onView={() => nav(`/accounting/ledger?acc=${encodeURIComponent(a.id)}`)} /> },
  ];
  return (
    <Bal>
      <Crumbs items={[ACC, VOU, { label: 'Ledger' }]} />
      <Title title="Ledger"><FySelector /></Title>
      <BTable rows={rows} cols={cols} noun="accounts" search="Search by account name or group…" empty="No accounts found."
        extra={<select className="bin" style={{ width: 'auto' }} value={grp} onChange={(e) => setGrp(e.target.value)}><option value="">All groups</option>{[...new Set(accts.map((a) => a.group))].sort().map((g) => <option key={g}>{g}</option>)}</select>} />
    </Bal>
  );
}
function LedgerView({ id }: { id: string }) {
  const { accts, txns, bal, fy } = useAcc();
  const nav = useNavigate();
  const a = accts.find((x) => x.id === id);
  const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  if (!a) return <Bal><Crumbs items={[ACC, { label: 'Ledger', to: '/accounting/ledger' }, { label: 'Not found' }]} /><p>Account not found.</p></Bal>;
  const b = bal.get(a.id)!;
  const all = entriesFor(txns, accts, a.id).filter((e) => e.date >= fy.start && e.date <= fy.end);
  const before = all.filter((e) => from && e.date < from).reduce((s, e) => s + e.debit - e.credit, 0);
  const shown = all.filter((e) => (!from || e.date >= from) && (!to || e.date <= to));
  let run = round2(b.opening + before); const open = run;
  const rows = shown.map((e, i) => { run = round2(run + e.debit - e.credit); return { ...e, id: String(i), run }; });
  const dr = rows.reduce((s, r) => s + r.debit, 0), cr = rows.reduce((s, r) => s + r.credit, 0);
  const xc = [{ header: 'Date' }, { header: 'Particulars' }, { header: 'Debit', num: true }, { header: 'Credit', num: true }, { header: 'Balance', num: true }];
  const data = () => rows.map((r) => [fmtDate(r.date), r.particulars + (r.txn.narration ? ` (${r.txn.narration})` : ''), r.debit || '', r.credit || '', `${inr(Math.abs(r.run))} ${r.run < 0 ? 'Cr' : 'Dr'}`]);
  const tot = ['', 'Total', round2(dr), round2(cr), `${inr(Math.abs(run))} ${run < 0 ? 'Cr' : 'Dr'}`];
  const open_ = (t: Txn) => t.src === 'voucher' && t.voucherType && nav(`/accounting/vouchers/${VTYPES.find((v) => v.type === t.voucherType)!.slug}/${t.srcId}?mode=view`);
  const cols: BCol<(typeof rows)[number]>[] = [
    { h: 'Date', cell: (r) => dmy(r.date), text: (r) => r.date }, { h: 'Voucher', cell: (r) => <span style={{ color: 'var(--bp)', fontWeight: 600 }}>{r.txn.label} {r.txn.no}</span>, text: (r) => r.txn.no },
    { h: 'Particulars', cell: (r) => <>{r.particulars.split(' · ').slice(1).join(' · ') || '—'}{r.txn.narration && <div style={{ color: 'var(--bm)' }}>{r.txn.narration}</div>}</>, text: (r) => r.particulars },
    { h: 'Debit', r: true, cell: (r) => (r.debit ? rs(r.debit) : '') }, { h: 'Credit', r: true, cell: (r) => (r.credit ? rs(r.credit) : '') }, { h: 'Balance', r: true, cell: (r) => <Dr n={r.run} /> },
    { h: 'Actions', cell: (r) => (r.txn.src === 'voucher' ? <Pills onView={() => open_(r.txn)} /> : <span style={{ color: 'var(--bm)' }}>{r.txn.src === 'bill' ? 'Bill' : r.txn.src === 'payment' ? 'Payment' : 'Expense'}</span>) },
  ];
  return (
    <Bal>
      <Crumbs items={[ACC, VOU, { label: 'Ledger', to: '/accounting/ledger' }, { label: a.name }]} />
      <Title title={a.name}><FySelector /><Btn onClick={() => nav('/accounting/ledger')}>← All Accounts</Btn></Title>
      <div className="stmt">
        <div className="st"><div><div className="sl">Opening Balance</div><div className="sv" style={{ fontSize: 15 }}><Dr n={open} /></div></div></div>
        <div className="st"><div><div className="sl">Total Debit</div><div className="sv" style={{ fontSize: 15 }}>{rs(dr)}</div></div></div>
        <div className="st"><div><div className="sl">Total Credit</div><div className="sv" style={{ fontSize: 15 }}>{rs(cr)}</div></div></div>
        <div className="st"><div><div className="sl">Closing Balance</div><div className="sv" style={{ fontSize: 15 }}><Dr n={run} /></div></div></div>
      </div>
      <BTable rows={rows} cols={cols} noun="entries" pageSize={25} search="Search entries…" empty="No entries in this period."
        extra={<div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <input className="bin" type="date" style={{ width: 'auto' }} value={from} onChange={(e) => setFrom(e.target.value)} /><span>to</span><input className="bin" type="date" style={{ width: 'auto' }} value={to} onChange={(e) => setTo(e.target.value)} />
          <Btn onClick={() => exportExcel(`Ledger-${a.name}`, `Ledger – ${a.name}`, xc, data(), tot)}>Excel</Btn>
          <Btn icon="print" onClick={() => printHtml(reportHtml(`Ledger – ${a.name}`, `${a.group} · ${fy.label}`, xc, data(), tot))}>Print</Btn></div>} />
    </Bal>
  );
}

/* ---------- Vouchers ---------- */
type Rule = 'any' | 'cash' | 'bank' | 'cb';
interface VT { slug: string; type: VoucherType; label: string; text: string; icon: string; tone: string; fromLabel: string; toLabel: string; fromRule: Rule; toRule: Rule }
const VTYPES: VT[] = [
  { slug: 'bank-receipt', type: 'bank_receipt', label: 'Bank Receipt', text: 'Record money received via bank through various activities.', icon: 'database', tone: 'c-amb', fromLabel: 'From Account', toLabel: 'To Account (Bank)', fromRule: 'any', toRule: 'bank' },
  { slug: 'bank-payment', type: 'bank_payment', label: 'Bank Payment', text: 'Make payments from bank for expenses and other payments.', icon: 'upload', tone: 'c-red', fromLabel: 'From Account (Bank)', toLabel: 'To Account', fromRule: 'bank', toRule: 'any' },
  { slug: 'cash-receipt', type: 'cash_receipt', label: 'Cash Receipt', text: 'Record cash received from customers or other sources.', icon: 'rupee', tone: 'c-org', fromLabel: 'From Account', toLabel: 'To Account (Cash)', fromRule: 'any', toRule: 'cash' },
  { slug: 'cash-payment', type: 'cash_payment', label: 'Cash Payment', text: 'Handle cash payments for expenses and other payments.', icon: 'wallet', tone: 'c-vio', fromLabel: 'From Account (Cash)', toLabel: 'To Account', fromRule: 'cash', toRule: 'any' },
  { slug: 'journal', type: 'journal', label: 'Journal Voucher', text: 'The most general voucher used to record adjustments in journal entries.', icon: 'file', tone: 'c-blu', fromLabel: 'Primary Account', toLabel: '', fromRule: 'any', toRule: 'any' },
  { slug: 'contra', type: 'contra', label: 'Contra Entry', text: 'Transfer funds between cash and bank accounts.', icon: 'swap', tone: 'c-tea', fromLabel: 'From Account', toLabel: 'To Account', fromRule: 'cb', toRule: 'cb' },
];
const pass = (rule: Rule, a: Acct) => rule === 'any' || (rule === 'cash' && isCashGroup(a.group)) || (rule === 'bank' && isBankGroup(a.group)) || (rule === 'cb' && (isCashGroup(a.group) || isBankGroup(a.group)));

function printVoucher(v: Voucher, name: (id: string) => string) {
  const label = VOUCHER_LABEL[v.type];
  const isJ = v.type === 'journal';
  const rows = isJ ? [[v.primarySide === 'credit' ? 'Credit' : 'Debit', name(v.fromId), v.amount], ...(v.lines || []).map((l) => [v.primarySide === 'credit' ? 'Debit' : 'Credit', name(l.accountId), l.amount])]
    : [['Debit', name(v.toId), v.amount], ['Credit', name(v.fromId), v.amount]];
  const body = `${companyHeader(label, `<div class="muted right">No. ${esc(v.no)}<br>Date ${esc(fmtDate(v.date))}</div>`)}
    <table><thead><tr><th>Side</th><th>Account</th><th class="num">Amount</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td class="num">${esc(inr(+r[2]))}</td></tr>`).join('')}</tbody></table>
    ${v.reference ? `<p>Cheque / UTR / Ref.: <b>${esc(v.reference)}</b>${v.chequeDate ? ` · ${esc(fmtDate(v.chequeDate))}` : ''}</p>` : ''}${v.narration ? `<p>Narration: ${esc(v.narration)}</p>` : ''}`;
  printHtml(wrapDoc(`${label} ${v.no}`, body));
}

export function VoucherPage() {
  const { slug, id } = useParams();
  const vt = VTYPES.find((v) => v.slug === slug);
  const nav = useNavigate();
  useOpenNew(() => vt && nav(`/accounting/vouchers/${vt.slug}/new`));
  if (!vt) return <Bal><p>Unknown voucher type.</p></Bal>;
  return id ? <VoucherEditor key={`${slug}${id}`} vt={vt} id={id} /> : <VoucherList vt={vt} />;
}
function VoucherList({ vt }: { vt: VT }) {
  const { db, name, fy } = useAcc();
  const nav = useNavigate();
  const rows = db.vouchers.filter((v) => v.type === vt.type && v.date >= fy.start && v.date <= fy.end).sort((a, b) => b.date.localeCompare(a.date) || b.no.localeCompare(a.no));
  const isJ = vt.type === 'journal';
  const base = `/accounting/vouchers/${vt.slug}`;
  const cols: BCol<Voucher>[] = [
    { h: 'Voucher No.', cell: (v) => <span style={{ color: '#ea580c', fontWeight: 600 }}>{v.no}</span>, text: (v) => v.no }, { h: 'Date', cell: (v) => dmy(v.date), text: (v) => v.date },
    { h: isJ ? 'Primary Account' : 'From Account', cell: (v) => name(v.fromId), text: (v) => name(v.fromId) },
    { h: isJ ? 'Other Side' : 'To Account', cell: (v) => (isJ ? (v.lines || []).map((l) => name(l.accountId)).join(', ') : name(v.toId)), text: (v) => (isJ ? (v.lines || []).map((l) => name(l.accountId)).join(' ') : name(v.toId)) },
    { h: 'Amount', cell: (v) => <b>₹ {v.amount.toLocaleString('en-IN')}</b>, text: (v) => v.amount },
    { h: 'Actions', cell: (v) => <Pills onView={() => nav(`${base}/${v.id}?mode=view`)} onEdit={() => nav(`${base}/${v.id}?mode=edit`)} onPrint={() => printVoucher(v, name)} onDelete={() => confirmDelete(v.no, () => deleteVoucher(v.id))} /> },
  ];
  return (
    <Bal>
      <Crumbs items={[ACC, VOU, { label: vt.label }]} />
      <Title title={vt.label}><FySelector /><Btn kind="org" icon="plus" onClick={() => nav(`${base}/new`)}>Add {vt.label}</Btn></Title>
      <BTable rows={rows} cols={cols} noun={`${vt.label.toLowerCase()}s`} search="Search by voucher no. or account name…" empty={`No ${vt.label.toLowerCase()}s found.`} />
    </Bal>
  );
}

function BalanceCard({ label, accountId, delta, bal, accts }: { label: string; accountId: string; delta: number; bal: Map<string, { closing: number }>; accts: Acct[] }) {
  const a = accts.find((x) => x.id === accountId); const cur = a ? bal.get(a.id)?.closing ?? 0 : 0;
  return (
    <div className="balcard"><div className="bl">{label}</div>
      {!a ? <span style={{ color: 'var(--bm)' }}>Select an account to see its balance.</span> : (
        <div style={{ display: 'grid', gap: 4 }}>
          <div>{a.name}</div>
          <div>Current: <b><Dr n={cur} /></b> {delta !== 0 && <span className={`tag ${delta < 0 ? 'cr' : 'dr'}`}>{delta < 0 ? 'CR' : 'DR'} {rs(Math.abs(delta))}</span>}</div>
          <div>After this voucher: <b><Dr n={round2(cur + delta)} /></b></div>
        </div>)}
    </div>
  );
}

function VoucherEditor({ vt, id }: { vt: VT; id: string }) {
  const [sp] = useSearchParams(); const nav = useNavigate();
  const { db } = useAcc();
  const rec = id !== 'new' ? db.vouchers.find((v) => v.id === id) : undefined;
  const { accts, bal } = useAcc(rec ? `v:${rec.id}` : undefined);
  const [mode, setMode] = useState(rec ? sp.get('mode') || 'view' : 'new');
  const view = mode === 'view'; const isJ = vt.type === 'journal'; const bank = vt.type.startsWith('bank');
  const [date, setDate] = useState(rec?.date || todayStr());
  const [fromId, setFromId] = useState(rec?.fromId || (vt.fromRule === 'cash' ? CASH_ID : vt.fromRule === 'bank' ? BANK_ID : ''));
  const [toId, setToId] = useState(rec?.toId || (vt.toRule === 'cash' ? CASH_ID : vt.toRule === 'bank' ? BANK_ID : ''));
  const [amount, setAmount] = useState(rec ? String(rec.amount) : '');
  const [narration, setNarration] = useState(rec?.narration || ''); const [reference, setReference] = useState(rec?.reference || ''); const [chequeDate, setChequeDate] = useState(rec?.chequeDate || '');
  const [side, setSide] = useState<'debit' | 'credit'>(rec?.primarySide || 'debit');
  const [lines, setLines] = useState<{ accountId: string; amount: string }[]>(rec?.lines?.length ? rec.lines.map((l) => ({ accountId: l.accountId, amount: String(l.amount) })) : [{ accountId: '', amount: '' }]);
  const base = `/accounting/vouchers/${vt.slug}`; const back = () => nav(base);
  const opts = (rule: Rule) => accts.filter((a) => pass(rule, a)).map((a) => ({ id: a.id, name: a.name, group: a.group }));
  const amt = num(amount); const lineTotal = round2(lines.reduce((s, l) => s + num(l.amount), 0));
  const T = `${view ? 'View' : rec ? 'Edit' : 'Add'} ${vt.label}`;
  const save = () => {
    try { saveVoucher({ id: rec?.id, type: vt.type, date, fromId, toId, amount: amt, narration, reference, chequeDate, primarySide: side, lines: lines.map((l) => ({ accountId: l.accountId, amount: num(l.amount) })) }); toast(`${vt.label} saved`); back(); }
    catch (e) { toastError(e); }
  };
  if (id !== 'new' && !rec) return <Bal><Crumbs items={[ACC, VOU, { label: vt.label, to: base }, { label: 'Not found' }]} /><p>This voucher was not found.</p></Bal>;
  return (
    <Bal>
      <Crumbs items={[ACC, VOU, { label: vt.label, to: base }, { label: T }]} />
      <Title title={T}><Btn onClick={back}>← Back</Btn></Title>
      <div className="formcard">
        <div className="formbody" style={view ? { pointerEvents: 'none' } : undefined}>
          <div className="frow">
            <FL label={vt.fromLabel} req><AccSelect options={opts(vt.fromRule)} value={fromId} onChange={setFromId} placeholder={isJ ? 'Select primary account' : 'Select account'} /></FL>
            {isJ ? <FL label="Primary Side" req><select className="bin" value={side} onChange={(e) => setSide(e.target.value as 'debit' | 'credit')}><option value="debit">Debit</option><option value="credit">Credit</option></select></FL>
              : <FL label={vt.toLabel} req><AccSelect options={opts(vt.toRule)} value={toId} onChange={setToId} /></FL>}
            <FL label="Amount" req><input type="number" className="bin" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} /></FL>
          </div>
          <div className="frow">
            <FL label="Date"><input type="date" className="bin" value={date} onChange={(e) => setDate(e.target.value)} /></FL>
            <FL label="Voucher Number" hint="(Auto)"><div className="bin ro">{rec ? rec.no : 'Auto-generated on save'}</div></FL>
          </div>
          {bank && <div className="frow">
            <FL label="Cheque No. / UTR / Ref."><input className="bin" placeholder="Optional" value={reference} onChange={(e) => setReference(e.target.value)} /></FL>
            <FL label="Cheque Date"><input type="date" className="bin" value={chequeDate} onChange={(e) => setChequeDate(e.target.value)} /></FL>
          </div>}
          {isJ && <div>
            <div className="sect" style={{ marginTop: 0 }}>{side === 'debit' ? 'Credit' : 'Debit'} side accounts</div>
            {lines.map((l, i) => (
              <div key={i} className="frow" style={{ gridTemplateColumns: '2fr 1fr auto', marginBottom: 10, alignItems: 'end' }}>
                <FL label="Account"><AccSelect options={opts('any')} value={l.accountId} onChange={(v) => setLines(lines.map((x, j) => (j === i ? { ...x, accountId: v } : x)))} /></FL>
                <FL label="Amount"><input type="number" className="bin" value={l.amount} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} /></FL>
                {lines.length > 1 ? <Btn onClick={() => setLines(lines.filter((_, j) => j !== i))}>✕</Btn> : <span />}
              </div>))}
            <Btn onClick={() => setLines([...lines, { accountId: '', amount: '' }])} icon="plus">Add account</Btn>
            <p className={`note ${Math.abs(lineTotal - amt) < 0.005 && lineTotal > 0 ? 'ok' : ''}`}>Lines total {rs(lineTotal)} · primary {rs(amt)} {Math.abs(lineTotal - amt) < 0.005 && lineTotal > 0 ? '✓ balanced' : '— both sides must match'}</p>
          </div>}
          {!isJ && <div className="frow" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <BalanceCard label="From Account" accountId={fromId} delta={-amt} bal={bal} accts={accts} />
            <BalanceCard label="To Account" accountId={toId} delta={amt} bal={bal} accts={accts} />
          </div>}
          {isJ && <BalanceCard label="Primary Account" accountId={fromId} delta={side === 'debit' ? amt : -amt} bal={bal} accts={accts} />}
          <FL label="Narration"><textarea className="bin" style={{ minHeight: 80, resize: 'vertical' }} placeholder="Any notes about this voucher…" value={narration} onChange={(e) => setNarration(e.target.value)} /></FL>
        </div>
        <div className="formfoot">
          <Btn onClick={back}>Cancel</Btn>
          {view ? <><Btn icon="print" onClick={() => rec && printVoucher(rec, (x) => accts.find((a) => a.id === x)?.name || '—')}>Print</Btn><Btn kind="org" icon="edit" onClick={() => setMode('edit')}>Edit</Btn></>
            : <Btn kind="org" icon="check" onClick={save}>{rec ? 'Save Changes' : `Save ${vt.label}`}</Btn>}
        </div>
      </div>
    </Bal>
  );
}

/* ---------- Day book / Cash book / Bank book ---------- */
function DateBox({ date, setDate, min, max }: { date: string; setDate: (d: string) => void; min: string; max: string }) {
  return <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span style={{ fontSize: 12, fontWeight: 600 }}>Date</span><input className="bin" type="date" style={{ width: 'auto' }} value={date} min={min} max={max} onChange={(e) => setDate(e.target.value)} /></div>;
}
export function DayBook() {
  const { txns, name, fy } = useAcc();
  const [date, setDate] = useState(todayStr());
  const rows = txns.filter((t) => t.date === date);
  const side = (t: Txn, dr: boolean) => t.lines.filter((l) => (dr ? l.dr : l.cr) > 0).map((l) => (l.accountId ? name(l.accountId) : l.label)).join(', ');
  const cols: BCol<Txn>[] = [
    { h: 'Voucher', cell: (t) => <><b>{t.no}</b><div style={{ color: 'var(--bm)' }}>{t.label}</div></>, text: (t) => t.no + t.label },
    { h: 'Debit Account', cell: (t) => side(t, true), text: (t) => side(t, true) }, { h: 'Credit Account', cell: (t) => side(t, false), text: (t) => side(t, false) },
    { h: 'Amount', r: true, cell: (t) => <b>{rs(t.amount)}</b> }, { h: 'Narration', cell: (t) => t.narration || '—', text: (t) => t.narration },
  ];
  return (
    <Bal>
      <Crumbs items={[ACC, REP, { label: 'Day Book' }]} />
      <Title title="Day Book"><FySelector /></Title>
      <BTable rows={rows} cols={cols} noun="transactions" pageSize={25} search="Search voucher or account…" empty="No transactions on this date."
        extra={<DateBox date={date} setDate={setDate} min={fy.start} max={fy.end} />}
        footer={<tr><td colSpan={3}>Total</td><td className="r">{rs(rows.reduce((s, t) => s + t.amount, 0))}</td><td /></tr>} />
    </Bal>
  );
}
export function CashBook({ kind }: { kind: 'cash' | 'bank' }) {
  const { accts, txns, name, fy } = useAcc();
  const [date, setDate] = useState(todayStr());
  const ids = new Set(accts.filter((a) => (kind === 'cash' ? isCashGroup(a.group) : isBankGroup(a.group))).map((a) => a.id));
  let opening = accts.filter((a) => ids.has(a.id)).reduce((x, a) => x + a.opening, 0);
  for (const t of txns) if (t.date < date) for (const l of t.lines) if (l.accountId && ids.has(l.accountId)) opening += l.dr - l.cr;
  opening = round2(opening);
  const rows = txns.filter((t) => t.date === date && t.lines.some((l) => l.accountId && ids.has(l.accountId))).map((t) => {
    const mine = t.lines.filter((l) => l.accountId && ids.has(l.accountId));
    return { id: t.id, t, dr: mine.reduce((s, l) => s + l.dr, 0), cr: mine.reduce((s, l) => s + l.cr, 0), other: t.lines.filter((l) => !(l.accountId && ids.has(l.accountId))).map((l) => (l.accountId ? name(l.accountId) : l.label)).join(', ') };
  });
  const tdr = rows.reduce((s, r) => s + r.dr, 0), tcr = rows.reduce((s, r) => s + r.cr, 0);
  const T = kind === 'cash' ? 'Cash Book' : 'Bank Book';
  const cols: BCol<(typeof rows)[number]>[] = [
    { h: 'Voucher', cell: (r) => <><b>{r.t.no}</b><div style={{ color: 'var(--bm)' }}>{r.t.label}</div></>, text: (r) => r.t.no }, { h: 'Particulars', cell: (r) => r.other, text: (r) => r.other },
    { h: 'Debit (In)', r: true, cell: (r) => (r.dr ? rs(r.dr) : '') }, { h: 'Credit (Out)', r: true, cell: (r) => (r.cr ? rs(r.cr) : '') },
  ];
  return (
    <Bal>
      <Crumbs items={[ACC, REP, { label: T }]} />
      <Title title={T}><FySelector /></Title>
      <div className="stmt">
        <div className="st"><div><div className="sl">Opening Balance</div><div className="sv" style={{ fontSize: 15 }}><Dr n={opening} /></div></div></div>
        <div className="st"><div><div className="sl">Total Debit</div><div className="sv" style={{ fontSize: 15 }}>{rs(tdr)}</div></div></div>
        <div className="st"><div><div className="sl">Total Credit</div><div className="sv" style={{ fontSize: 15 }}>{rs(tcr)}</div></div></div>
        <div className="st"><div><div className="sl">Closing Balance</div><div className="sv" style={{ fontSize: 15 }}><Dr n={round2(opening + tdr - tcr)} /></div></div></div>
      </div>
      <BTable rows={rows} cols={cols} noun="transactions" search="Search…" empty="No transactions on this date." extra={<DateBox date={date} setDate={setDate} min={fy.start} max={fy.end} />} />
    </Bal>
  );
}

/* ---------- Receivable / Payable ---------- */
export function BalanceList({ side }: { side: 'receivable' | 'payable' }) {
  const { accts, bal } = useAcc();
  const nav = useNavigate();
  const rec = side === 'receivable';
  const rows = accts.filter((a) => !isCashGroup(a.group) && !isBankGroup(a.group)).map((a) => ({ ...a, closing: bal.get(a.id)!.closing })).filter((a) => (rec ? a.closing > 0.005 : a.closing < -0.005)).sort((a, b) => Math.abs(b.closing) - Math.abs(a.closing));
  const total = rows.reduce((s, r) => s + Math.abs(r.closing), 0);
  const cols: BCol<(typeof rows)[number]>[] = [
    { h: 'Account', cell: (a) => <b>{a.name}</b>, text: (a) => a.name }, { h: 'Group', cell: (a) => a.group, text: (a) => a.group }, { h: 'Mobile No.', cell: (a) => a.mobile || '—', text: (a) => a.mobile || '' },
    { h: rec ? 'Receivable' : 'Payable', r: true, cell: (a) => <Dr n={a.closing} /> },
    { h: 'Actions', cell: (a) => <Pills onView={() => nav(`/accounting/ledger?acc=${encodeURIComponent(a.id)}`)} /> },
  ];
  return (
    <Bal>
      <Crumbs items={[ACC, REP, { label: rec ? 'Receivable' : 'Payable' }]} />
      <Title title={rec ? 'Receivable' : 'Payable'}><FySelector /></Title>
      <div className="stmt"><div className="st"><div><div className="sl">{rec ? 'Total Receivable' : 'Total Payable'}</div><div className="sv">{rs(total)}</div></div></div><div className="st"><div><div className="sl">Accounts</div><div className="sv">{rows.length}</div></div></div></div>
      <BTable rows={rows} cols={cols} noun="accounts" search="Search account…" empty={rec ? 'Nobody owes you money.' : 'You owe nobody money.'} />
    </Bal>
  );
}

/* ---------- Balance sheet / P&L ---------- */
type Grp = [string, { name: string; amt: number }[]][];
function GroupBlock({ title, groups }: { title: string; groups: Grp }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '.06em', color: 'var(--bm)', fontWeight: 700, marginBottom: 6 }}>{title}</div>
      {groups.length === 0 && <div className="bsrow" style={{ color: 'var(--bm)' }}>None</div>}
      {groups.map(([g, items]) => (
        <div key={g}><div className="bsrow g"><span>{g}</span><span>{rs(items.reduce((s, i) => s + i.amt, 0))}</span></div>
          {items.map((i) => <div key={i.name} className="bsrow sub"><span>{i.name}</span><span>{rs(i.amt)}</span></div>)}</div>))}
    </div>
  );
}
export function BalanceSheet() {
  const { accts, txns, bal, fy } = useAcc();
  const mk = () => new Map<string, { name: string; amt: number }[]>();
  const side = { assets: mk(), liab: mk(), cap: mk() };
  const put = (mp: ReturnType<typeof mk>, g: string, name: string, amt: number) => mp.set(g, [...(mp.get(g) || []), { name, amt: round2(amt) }]);
  for (const a of accts) {
    const c = bal.get(a.id)!.closing; if (Math.abs(c) < 0.005) continue;
    const n = GROUP_NATURE[a.group];
    if (n === 'income' || n === 'expense') continue;
    if (n === 'capital') put(side.cap, a.group, a.name, -c);
    else if (a.group === 'Sundry Debtors' || a.group === 'Sundry Creditors' || n === 'asset') { if (c > 0) put(side.assets, a.group, a.name, c); else put(side.liab, a.group, a.name, -c); }
    else if (c < 0) put(side.liab, a.group, a.name, -c); else put(side.assets, a.group, a.name, c);
  }
  const prior = profitOf(accts, txns, undefined, new Date(Date.parse(fy.start) - 86400000).toISOString().slice(0, 10)).net;
  const cur = profitOf(accts, txns, fy.start, fy.end).net;
  const tot = (mp: ReturnType<typeof mk>) => round2([...mp.values()].flat().reduce((s, i) => s + i.amt, 0));
  const A = tot(side.assets), L = round2(tot(side.liab) + tot(side.cap) + prior + cur), diff = round2(A - L);
  return (
    <Bal>
      <Crumbs items={[ACC, REP, { label: 'Balance Sheet' }]} />
      <Title title="Balance Sheet"><FySelector /></Title>
      <div className="bcard"><div className="twocol">
        <div><h3 style={{ margin: '0 0 12px', fontSize: 15 }}>Liabilities & Capital</h3>
          <GroupBlock title="Liabilities" groups={[...side.liab.entries()]} /><GroupBlock title="Capital" groups={[...side.cap.entries()]} />
          <div className="bsrow"><span>Previous years' profit / (loss)</span><span>{rs(prior)}</span></div><div className="bsrow"><span>Net profit / (loss) this year</span><span>{rs(cur)}</span></div>
          <div className="bsrow tot"><span>Total</span><span>{rs(L)}</span></div></div>
        <div><h3 style={{ margin: '0 0 12px', fontSize: 15 }}>Assets</h3>
          <GroupBlock title="Assets" groups={[...side.assets.entries()]} />
          <div className="bsrow tot"><span>Total</span><span>{rs(A)}</span></div></div>
      </div></div>
      <p className={`note ${Math.abs(diff) < 0.01 ? 'ok' : 'bad'}`}>{Math.abs(diff) < 0.01 ? '✓ Balance sheet is balanced.' : `Difference of ${rs(Math.abs(diff))} (${diff > 0 ? 'assets higher' : 'liabilities higher'}). Usually the opening balances of accounts do not net to zero.`} As on {dmy(fy.end)}.</p>
    </Bal>
  );
}
export function ProfitLoss() {
  const { accts, txns, bal, fy } = useAcc();
  const s = synth(txns, fy.start, fy.end); const p = profitOf(accts, txns, fy.start, fy.end);
  const rows = (nat: 'income' | 'expense'): Grp => {
    const m = new Map<string, { name: string; amt: number }[]>();
    accts.filter((a) => GROUP_NATURE[a.group] === nat).forEach((a) => { const b = bal.get(a.id)!; const amt = nat === 'income' ? round2(b.cr - b.dr) : round2(b.dr - b.cr); if (Math.abs(amt) > 0.004) m.set(a.group, [...(m.get(a.group) || []), { name: a.name, amt }]); });
    return [...m.entries()];
  };
  const gross = round2(s.sales - s.purchase);
  return (
    <Bal>
      <Crumbs items={[ACC, REP, { label: 'Profit & Loss Account' }]} />
      <Title title="Profit & Loss Account"><FySelector /></Title>
      <div className="stmt">
        <div className="st"><div><div className="sl">Sales</div><div className="sv" style={{ fontSize: 15 }}>{rs(s.sales)}</div></div></div>
        <div className="st"><div><div className="sl">Purchases</div><div className="sv" style={{ fontSize: 15 }}>{rs(s.purchase)}</div></div></div>
        <div className="st"><div><div className="sl">Gross Profit</div><div className={`sv ${gross < 0 ? 'bad' : ''}`} style={{ fontSize: 15 }}>{rs(gross)}</div></div></div>
        <div className="st"><div><div className="sl">Net {p.net >= 0 ? 'Profit' : 'Loss'}</div><div className={`sv ${p.net < 0 ? 'bad' : 'ok'}`} style={{ fontSize: 15 }}>{rs(Math.abs(p.net))}</div></div></div>
      </div>
      <div className="bcard"><div className="twocol">
        <div><GroupBlock title="Trading" groups={[['Sales', [{ name: 'Sales (all bills)', amt: s.sales }]], ['Purchases', [{ name: 'Purchases (all bills)', amt: s.purchase }]]]} /><GroupBlock title="Indirect Income" groups={rows('income')} /></div>
        <div><GroupBlock title="Indirect Expenses" groups={rows('expense')} /><div className="bsrow tot"><span>Net {p.net >= 0 ? 'Profit' : 'Loss'}</span><span>{rs(Math.abs(p.net))}</span></div></div>
      </div></div>
      <p className="note">Sales and purchase figures are bill totals from Sales, Purchase and Job Work (after sales returns), including any GST on them.</p>
    </Bal>
  );
}

export type { ReactNode };

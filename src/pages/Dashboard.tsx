import { useMemo, useState } from 'react';
import { computeBalances } from '../core/inventory';
import { useNavigate } from 'react-router-dom';
import { useDB } from '../core/store';
import { computeStats } from '../core/stats';
import { Badge, Card, Stat } from '../components/ui';
import { Legend, MonthlyBars } from '../components/Charts';
import { fmtDate, inr0, monthLabel, nf } from '../core/format';
import { nm } from '../core/lookup';
import { jwGivenStatus, jwGivenTotals, jwReceivedStatus, jwReceivedTotals } from '../core/ledger';
import { batchStats } from './Production';
import { Icon } from '../components/Icon';
import { todayStr } from '../core/format';

function smooth(pts: [number, number][]) { if (pts.length < 2) return ''; let d = `M${pts[0][0]},${pts[0][1]}`; for (let i = 1; i < pts.length; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; const cx = (x0 + x1) / 2; d += ` C${cx},${y0} ${cx},${y1} ${x1},${y1}`; } return d; }
const KPI_COL: Record<string, string> = { green: '#2f9e1f', orange: '#f97316', purple: '#7c3aed', blue: '#2b8be0', teal: '#14b8a6', red: '#f2623f' };
function Kpi({ label, value, img, tone, trend, series, clock, onClick }: { label: string; value: string; img: string; tone: string; trend?: number | null; series: number[]; clock?: boolean; onClick: () => void }) {
  const W = 160, H = 46;
  // visual smoothing only (3-point moving average, twice) so the line reads as a trend
  const sm = (a: number[]) => a.map((_, i) => { const w = a.slice(Math.max(0, i - 1), i + 2); return w.reduce((x, y) => x + y, 0) / w.length; });
  const ser = sm(sm(series)); const hi = Math.max(1, ...ser), lo = Math.min(...ser), span = Math.max(1e-9, hi - lo);
  const pts: [number, number][] = ser.map((v, i) => [(i / Math.max(1, ser.length - 1)) * W, H - 6 - (0.12 + 0.76 * ((v - lo) / span)) * (H - 14)]);
  const line = smooth(pts), col = KPI_COL[tone], gid = `kg-${tone}`;
  const dispVal = value.replace('₹', '₹ ');
  return (
    <button className={`kpi k-${tone}`} onClick={onClick}>
      <div className="kpi-top"><img className="kpi-img" src={`/img/${img}.png`} alt="" /><div className="kpi-txt"><span className="kpi-l">{label}</span><span className="kpi-v">{dispVal}</span></div></div>
      <div className="kpi-bot">
        {clock ? (tone === 'teal' ? <span className="kpi-clock-sp" /> : <span className="kpi-clock" style={{ color: col }}><Icon name="clock" size={18} /></span>) : <span className={`kpi-tr ${trend != null && trend < 0 ? 'down' : 'up'}`}>{trend == null ? '—' : `${trend >= 0 ? '↑' : '↓'} ${Math.abs(trend).toFixed(0)}%`}</span>}
        <svg className="spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none"><defs><linearGradient id={gid} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={col} stopOpacity=".22" /><stop offset="1" stopColor={col} stopOpacity="0" /></linearGradient></defs>
          <path d={`${line} L${W},${H} L0,${H} Z`} fill={`url(#${gid})`} /><path d={line} fill="none" stroke={col} strokeWidth="1.8" strokeLinecap="round" /></svg>
        {clock && tone === 'teal' && <span className="kpi-clock-badge" style={{ color: col }}><Icon name="clock" size={15} /></span>}
      </div>
    </button>
  );
}
const cum = (a: number[]) => { let t = 0; return a.map((v) => (t += v)); };
const pctChange = (arr: number[]) => { const n = arr.length, a = arr.slice(n - 3).reduce((x, y) => x + y, 0), b = arr.slice(n - 6, n - 3).reduce((x, y) => x + y, 0); return b > 0 ? ((a - b) / b) * 100 : null; };

const KIND_IMG: Record<string, string> = { raw: 'p-main', main: 'p-main', flex: 'p-flex', other: 'p-other', waste: 'p-waste' };
const ACT_STYLE: Record<string, { bg: string; fg: string }> = { cart: { bg: '#2f9e1f', fg: '#fff' }, factory: { bg: '#ece4fb', fg: '#7c3aed' }, chart: { bg: '#e0eefc', fg: '#2b8be0' }, wallet: { bg: '#f59e0b', fg: '#fff' } };
const PEND_STYLE = [['#fff1e3', '#f97316', '#e8f6e6', '#16803a'], ['#fff1e3', '#f97316', '#ffefe3', '#ea580c'], ['#e0eefc', '#2b8be0', '#e0eefc', '#1d6fc4'], ['#ece4fb', '#7c3aed', '#ece4fb', '#6d28d9'], ['#e3f6ea', '#16a34a', '#e8f6e6', '#16803a']];
const KIND_COL: Record<string, string> = { raw: '#2f9e1f', main: '#2f9e1f', flex: '#f59e0b', other: '#7c3aed', waste: '#9ca3af' };
const ago = (iso: string) => { const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000)); return m < 1 ? 'just now' : m < 60 ? `${m} mins ago` : m < 1440 ? `${Math.round(m / 60)} hour${Math.round(m / 60) > 1 ? 's' : ''} ago` : `${Math.round(m / 1440)} days ago`; };

export default function Dashboard() {
  const db = useDB(); const nav = useNavigate();
  const [prodRange, setProdRange] = useState<'this' | 'last' | 'all'>('this');
  const [stockGodown, setStockGodown] = useState('');
  const s = useMemo(() => computeStats(db), [db]);
  const year = new Date().getFullYear();
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
  const m = months.map((k) => s.monthly(k));
  const last6 = months.map((k) => s.monthly(k));
  const kindOfProd = (id: string) => db.categories.find((c) => c.id === db.products.find((p) => p.id === id)?.categoryId)?.kind || 'other';
  const inRangeY = (d: string) => prodRange === 'all' || d.startsWith(String(prodRange === 'this' ? year : year - 1));
  const outByKind = useMemo(() => { const x: Record<string, number> = { main: 0, flex: 0, other: 0, waste: 0 }; db.batches.filter((b) => b.status === 'Completed' && inRangeY(b.date)).forEach((b) => b.outputs.forEach((o) => { const k = kindOfProd(o.productId); x[k === 'raw' ? 'other' : k] += o.qtyKg; })); return x; }, [db]);
  const outTotal = Object.values(outByKind).reduce((a, b) => a + b, 0);
  const stockMap = useMemo(() => { const x = new Map<string, number>(); for (const b of computeBalances(db.stockMovements.filter((m) => !m.external && (!stockGodown || m.godownId === stockGodown))).values()) x.set(b.productId, (x.get(b.productId) || 0) + b.available); return x; }, [db, stockGodown]);
  const stockTotal = [...s.byProduct.values()].reduce((a, b) => a + b, 0);
  const stockSeries = months.map((k) => db.stockMovements.filter((m) => !m.external && m.date.slice(0, 7) <= k).reduce((t, m) => t + (m.direction === 'IN' ? m.qtyKg : -m.qtyKg), 0));
  const stock = [...stockMap.entries()].map(([id, v]) => ({ id, name: nm(db.products, id), v, kind: kindOfProd(id) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v).slice(0, 5);
  const stockMax = Math.max(1, ...stock.map((x) => x.v));
  const pendingYard = db.yardEntries.filter((y) => y.qtyReceivedKg === undefined);
  const events = [
    ...db.purchases.map((p) => ({ at: p.createdAt, t: 'New Purchase Added', d: `${p.kind === 'outside' ? 'Outside' : 'Onion'} Purchase #${p.no}`, ic: 'cart', c: '#2f9e1f' })),
    ...db.batches.map((b) => ({ at: b.createdAt, t: b.status === 'Completed' ? 'Production Batch Completed' : 'Production Batch Started', d: `Batch #${b.no}`, ic: 'factory', c: '#7c3aed' })),
    ...db.salesInvoices.map((i) => ({ at: i.createdAt, t: 'Sales Invoice Generated', d: `Invoice #${i.no}`, ic: 'chart', c: '#2b8be0' })),
    ...db.payments.map((p) => { const d = s.ledger.find((x) => x.refType === p.refType && x.refId === p.refId); return { at: p.createdAt, t: p.direction === 'receipt' ? 'Payment Received' : 'Payment Made', d: `${inr0(p.amount)} ${p.direction === 'receipt' ? 'from' : 'to'} ${d?.partyName || ''}`, ic: 'wallet', c: '#f59e0b' }; }),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 4);
  const recent = <T extends { date: string; createdAt: string }>(a: T[], n = 5) => [...a].sort((x, y) => y.date.localeCompare(x.date) || y.createdAt.localeCompare(x.createdAt)).slice(0, n);
  const jw = [...db.jobWorkGiven.filter((j) => jwGivenTotals(j).pending > 0.0005).map((j) => ({ id: j.id, no: j.no, who: nm(db.jobWorkCompanies, j.companyId), kind: 'Given', pending: jwGivenTotals(j).pending, status: jwGivenStatus(j), to: '/jobwork/given' })), ...db.jobWorkReceived.filter((j) => jwReceivedTotals(j).pending > 0.0005).map((j) => ({ id: j.id, no: j.no, who: nm(db.jobWorkCompanies, j.clientId), kind: 'Received', pending: jwReceivedTotals(j).pending, status: jwReceivedStatus(j), to: '/jobwork/received' }))].slice(0, 6);
  const pendingItems: [string, number, string, string][] = [
    ['Marketing Yard Entries', pendingYard.length, '/yard', 'yard'], ['Pending Cheques', db.cheques.filter((c) => c.status === 'Issued' || c.status === 'Pending').length, '/yard', 'receipt'],
    ['Outstanding Receipts', s.ledger.filter((d) => d.direction === 'receivable' && d.outstanding > 0.005).length, '/accounts/receivables', 'wallet'], ['Pending Payments', s.ledger.filter((d) => d.direction === 'payable' && d.outstanding > 0.005).length, '/accounts/payables', 'rupee'], ['Job Work Pending', s.pendingJW, '/jobwork/given', 'wrench'],
  ];
  const segs = [['Main Product', 'main', '#2f9e1f'], ['Flex', 'flex', '#f59e0b'], ['Other', 'other', '#7c3aed'], ['Waste', 'waste', '#d1d5db']] as const;
  const R = 78, C = 2 * Math.PI * R; let acc = 0;
  const empty = !db.purchases.length && !db.salesInvoices.length && !db.batches.length;
  return (
    <>
      <div className="dash-fit">
      <div className="hero-row">
        <div className="hero"><div className="hero-text"><h2>RAM FOODS</h2><p>Quality Processing • Better Tomorrow</p></div></div>
        <div className="datecard">
          <svg className="dc-leaf" viewBox="0 0 140 120" aria-hidden="true" preserveAspectRatio="xMaxYMax meet"><path d="M82 120C66 86 74 40 120 4c12 46-8 90-38 116Z" fill="#d4e7bd"/><path d="M82 120C84 84 98 44 120 4" stroke="#f1f7ea" strokeWidth="2.6" fill="none" strokeLinecap="round"/><path d="M90 84c8-4 14-10 18-18M88 98c8-2 16-8 22-16M94 68c4-2 8-6 10-12" stroke="#eaf3df" strokeWidth="1.4" fill="none" strokeLinecap="round"/><path d="M78 120C58 99 34 94 2 99c8 18 36 30 76 21Z" fill="#cfe3b6"/><path d="M78 120C58 108 36 102 10 101" stroke="#eef5e6" strokeWidth="1.8" fill="none" strokeLinecap="round"/><path d="M94 120c8-15 26-26 46-27-3 15-22 28-46 27Z" fill="#d9eac4"/></svg>
          <svg className="dc-cal" viewBox="0 0 32 32" aria-hidden="true"><rect x="3" y="6" width="26" height="23" rx="4" fill="none" stroke="#2f8a1f" strokeWidth="2.6"/><path d="M3.5 7.5h25v5.5h-25z" fill="#2f8a1f"/><path d="M10 3v6M22 3v6" stroke="#2f8a1f" strokeWidth="2.8" strokeLinecap="round"/><g fill="#2f8a1f"><rect x="8" y="16.5" width="3.6" height="3" rx=".7"/><rect x="14.2" y="16.5" width="3.6" height="3" rx=".7"/><rect x="20.4" y="16.5" width="3.6" height="3" rx=".7"/><rect x="8" y="22" width="3.6" height="3" rx=".7"/><rect x="14.2" y="22" width="3.6" height="3" rx=".7"/><rect x="20.4" y="22" width="3.6" height="3" rx=".7"/></g></svg>
          <div className="dc-txt"><span>Today's Date</span><b>{fmtDate(todayStr())}</b><small>{new Date().toLocaleDateString('en-IN', { weekday: 'long' })}</small></div>
        </div>
      </div>
      <div className="kpi-grid">
        <Kpi label="Total Purchase" value={inr0(s.purchaseValue)} img="k-purchase" tone="green" series={last6.map((x) => x.purchase)} trend={pctChange(last6.map((x) => x.purchase))} onClick={() => nav('/purchase/invoices')} />
        <Kpi label="Total Production" value={`${nf(s.finishedMade, 0)} kg`} img="k-production" tone="orange" series={last6.map((x) => x.output)} trend={pctChange(last6.map((x) => x.output))} onClick={() => nav('/production/reports')} />
        <Kpi label="Total Stock" value={`${nf(stockTotal, 0)} kg`} img="k-stock" tone="purple" series={stockSeries} trend={pctChange(stockSeries)} onClick={() => nav('/inventory/stock')} />
        <Kpi label="Total Sales" value={inr0(s.salesValue)} img="k-sales" tone="blue" series={last6.map((x) => x.sales)} trend={pctChange(last6.map((x) => x.sales))} onClick={() => nav('/sales/invoices')} />
        <Kpi label="Pending Receivables" value={inr0(s.receivable)} img="k-recv" tone="teal" series={cum(last6.map((x) => x.sales))} clock onClick={() => nav('/accounts/receivables')} />
        <Kpi label="Pending Payables" value={inr0(s.payable)} img="k-pay" tone="red" series={cum(last6.map((x) => x.purchase))} clock onClick={() => nav('/accounts/payables')} />
      </div>
      <div className="chart-row">
        <Card title={<span className="ct"><Icon name="bars" size={20} />Monthly Purchase vs Sales</span>} actions={<Legend items={[{ label: 'Purchase', color: '#2f9e1f' }, { label: 'Sales', color: '#f59e0b' }]} />}>
          <MonthlyBars labels={months.map((k) => monthLabel(k).split(' ')[0])} series={[{ name: 'Purchase', color: '#1f8a1a', light: '#8fd36a', values: m.map((x) => x.purchase) }, { name: 'Sales', color: '#f59e0b', light: '#fbd38a', values: m.map((x) => x.sales) }]} />
        </Card>
        <Card title={<span className="ct"><Icon name="bars" size={20} />Production Overview</span>} actions={<select className="pill-sel" value={prodRange} onChange={(e) => setProdRange(e.target.value as any)}><option value="this">This Year</option><option value="last">Last Year</option><option value="all">All Time</option></select>}>
          {outTotal > 0 ? (
            <div className="donut-wrap">
              <svg viewBox="0 0 200 200" className="donut"><g transform="rotate(-90 100 100)">{segs.map(([l, k, col]) => { const v = outByKind[k]; const len = (v / outTotal) * C; const el = <circle key={l} cx={100} cy={100} r={R} fill="none" stroke={col} strokeWidth={22} strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-acc}><title>{`${l}: ${nf(v, 0)} KG`}</title></circle>; acc += len; return el; })}</g>
                <text x={100} y={98} textAnchor="middle" className="donut-n">{outTotal >= 1000 ? (outTotal / 1000).toFixed(1) + 'T' : nf(outTotal, 0)}</text><text x={100} y={120} textAnchor="middle" className="ax">Total Output</text></svg>
              <div className="donut-legend">{segs.map(([l, k, col]) => <div key={l}><i style={{ background: col, borderRadius: '50%' }} /><span>{l}</span><b>{Math.round((outByKind[k] / outTotal) * 100)}%</b></div>)}</div>
            </div>
          ) : <div className="chart-empty">No production this year</div>}
        </Card>
        <Card title={<span className="ct"><Icon name="box" size={20} />Stock by Product</span>} actions={<select className="pill-sel" value={stockGodown} onChange={(e) => setStockGodown(e.target.value)}><option value="">All Godowns</option>{db.godowns.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>}>
          {stock.length ? <div className="stock-list">{stock.map((x) => (
            <div key={x.id} className="stock-row"><img src={`/img/${KIND_IMG[x.kind] || 'p-other'}.png`} alt="" /><div className="sr-mid"><span>{x.name}</span><div className="sr-bar"><div style={{ width: `${(x.v / stockMax) * 100}%`, background: KIND_COL[x.kind] }} /></div></div><b>{nf(x.v, 0)} kg</b></div>))}</div> : <div className="chart-empty">No stock yet</div>}
        </Card>
      </div>
      <div className="bottom-row">
        <Card title={<span className="ct bolt"><Icon name="bolt" size={20} />Recent Activities</span>} pad={false} actions={<button className="link-btn" onClick={() => nav('/inventory/movements')}>View All →</button>}>
          {events.length ? <div className="act-list">{events.map((e, i) => <div key={i} className="act"><span className="act-ic" style={{ background: ACT_STYLE[e.ic].bg, color: ACT_STYLE[e.ic].fg }}><Icon name={e.ic} size={17} /></span><div><b>{e.t}</b><div className="sub">{e.d} · {ago(e.at)}</div></div></div>)}</div> : <div className="empty"><p>Activity will appear here.</p></div>}
        </Card>
        <Card title={<span className="ct clk"><Icon name="clock" size={20} />Pending Items</span>} pad={false} actions={<button className="link-btn" onClick={() => nav('/accounts/payables')}>View All →</button>}>
          <div className="pending-list">{pendingItems.map(([l, n, to, ic], i) => <button key={l} onClick={() => nav(to)}><span className="pi" style={{ background: PEND_STYLE[i][0], color: PEND_STYLE[i][1] }}><Icon name={ic} size={16} /></span>{l}<span className="n" style={{ background: PEND_STYLE[i][2], color: PEND_STYLE[i][3] }}>{n}</span></button>)}</div>
        </Card>
        <div className="side-col">
          <div className="promo"><h3>Efficient Manufacturing.<br />Profitable Growth.</h3><p>Smart ERP for a stronger business</p><button className="btn" onClick={() => nav('/reports')}>View Reports →</button></div>
          <div className="help"><Icon name="headset" size={34} /><div><b>Need Help?</b><small>Our support team is here to assist you.</small></div><button className="link-btn" onClick={() => nav('/masters?tab=company')}>Contact Support →</button></div>
        </div>
      </div>

      </div>
      {empty && (
        <div className="info-box" style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginTop: 16 }}>
          <Icon name="info" /> <span style={{ flex: 1 }}>Welcome to RAM FOODS. Start by adding your suppliers and customers, then record your first purchase.</span>
          <button className="btn btn-primary btn-sm" onClick={() => nav('/masters')}>Open Masters</button><button className="btn btn-outline btn-sm" onClick={() => nav('/purchase/onion?new=1')}>New Purchase</button>
        </div>
      )}
      <h3 className="section-title">More Business Figures</h3>
      <div className="stat-grid">
        <Stat label="Total Raw Onion Purchased" value={`${nf(s.rawPurchased, 0)} KG`} icon="cart" onClick={() => nav('/purchase/invoices')} />
        <Stat label="Onion Sent to Yard" value={`${nf(s.sentToYard, 0)} KG`} icon="yard" tone="orange" onClick={() => nav('/yard')} />
        <Stat label="Total Onion Processed" value={`${nf(s.processed, 0)} KG`} icon="factory" onClick={() => nav('/production/batches')} />
        <Stat label="Raw Material Stock" value={`${nf(s.rawStock, 0)} KG`} icon="leaf" onClick={() => nav('/inventory/stock')} />
        <Stat label="Finished Stock" value={`${nf(s.finStock, 0)} KG`} icon="box" tone="orange" onClick={() => nav('/inventory/stock')} />
        <Stat label="Broker Commission" value={inr0(s.brokerage)} sub={`${inr0(s.brokerPending)} pending`} icon="users" tone="blue" onClick={() => nav('/brokers/ledger')} />
        <Stat label="Pending Job Work" value={s.pendingJW} sub={`${nf(s.pendingJWKg, 0)} KG`} icon="wrench" tone="orange" onClick={() => nav('/jobwork/given')} />
      </div>
      <div className="grid-3">
        <Card title="Recent Purchases" pad={false} actions={<button className="link-btn" onClick={() => nav('/purchase/invoices')}>View all</button>}>
          {db.purchases.length ? <div className="mini-list">{recent(db.purchases).map((p) => <div className="mini-row click" key={p.id} onClick={() => nav('/purchase/invoices')}><div><b>{nm(db.suppliers, p.supplierId)}</b><div className="sub">{p.no} · {fmtDate(p.date)} · {nf(p.qtyKg, 0)} KG</div></div><b>{inr0(p.total)}</b></div>)}</div> : <div className="empty"><p>No purchases yet.</p></div>}
        </Card>
        <Card title="Recent Sales" pad={false} actions={<button className="link-btn" onClick={() => nav('/sales/invoices')}>View all</button>}>
          {db.salesInvoices.length ? <div className="mini-list">{recent(db.salesInvoices).map((p) => <div className="mini-row click" key={p.id} onClick={() => nav('/sales/invoices')}><div><b>{nm(db.customers, p.customerId)}</b><div className="sub">{p.no} · {fmtDate(p.date)}</div></div><b>{inr0(p.total)}</b></div>)}</div> : <div className="empty"><p>No sales yet.</p></div>}
        </Card>
        <Card title="Latest Production Batches" pad={false} actions={<button className="link-btn" onClick={() => nav('/production/batches')}>View all</button>}>
          {db.batches.length ? <div className="mini-list">{recent(db.batches).map((b) => <div className="mini-row click" key={b.id} onClick={() => nav('/production/batches')}><div><b>{b.no} · {nm(db.products, b.rawProductId)}</b><div className="sub">{fmtDate(b.date)} · {nf(b.inputKg, 0)} KG in</div></div><Badge tone="green">{nf(batchStats(db, b).goodYield, 1) + '% yield'}</Badge></div>)}</div> : <div className="empty"><p>No batches yet.</p></div>}
        </Card>
        <Card title="Pending Yard Transactions" pad={false} actions={<button className="link-btn" onClick={() => nav('/yard')}>View all</button>}>
          {pendingYard.length ? <div className="mini-list">{pendingYard.slice(0, 5).map((y) => <div className="mini-row click" key={y.id} onClick={() => nav('/yard')}><div><b>{y.no}</b><div className="sub">{nm(db.suppliers, y.supplierId)} · {y.yardName}</div></div><div style={{ textAlign: 'right' }}><b>{nf(y.qtySentKg, 0)} KG</b><div className="sub">{fmtDate(y.date)}</div></div></div>)}</div> : <div className="empty"><p>No yard entries waiting.</p></div>}
        </Card>
        <Card title="Pending Job Work" pad={false}>
          {jw.length ? <div className="mini-list">{jw.map((j) => <div className="mini-row click" key={j.id} onClick={() => nav(j.to)}><div><b>{j.who}</b><div className="sub">{j.no} · {j.kind}</div></div><div style={{ textAlign: 'right' }}><b>{nf(j.pending, 0)} KG</b><div><Badge>{j.status}</Badge></div></div></div>)}</div> : <div className="empty"><p>No pending job work.</p></div>}
        </Card>
      </div>
    </>
  );
}

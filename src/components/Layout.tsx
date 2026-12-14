import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Icon, Logo } from './Icon';
import { useDB, useSettings } from '../core/store';
import { buildLedger } from '../core/ledger';
import { fmtDate, todayStr } from '../core/format';

export interface NavItem { label: string; icon: string; path?: string; children?: { label: string; path: string }[] }
export const NAV: NavItem[] = [
  { label: 'Dashboard', icon: 'home', path: '/' },
  { label: 'Purchase Management', icon: 'cart', children: [{ label: 'Onion Purchase', path: '/purchase/onion' }, { label: 'Outside Purchase', path: '/purchase/outside' }, { label: 'Purchase Invoices', path: '/purchase/invoices' }] },
  { label: 'Marketing Yard', icon: 'yard', path: '/yard' },
  { label: 'Production & Processing', icon: 'factory', children: [{ label: 'Processing Batches', path: '/production/batches' }, { label: 'Production Reports', path: '/production/reports' }] },
  { label: 'Inventory Management', icon: 'box', children: [{ label: 'Stock Overview', path: '/inventory/stock' }, { label: 'Godown Management', path: '/inventory/godowns' }, { label: 'Stock Movements', path: '/inventory/movements' }, { label: 'Stock Transfer', path: '/inventory/transfer' }] },
  { label: 'Broker Management', icon: 'users', children: [{ label: 'Brokers', path: '/brokers/list' }, { label: 'Broker Orders', path: '/brokers/orders' }, { label: 'Brokerage Ledger', path: '/brokers/ledger' }] },
  { label: 'Sales Management', icon: 'tag', children: [{ label: 'Sales Orders', path: '/sales/orders' }, { label: 'Sales Invoices', path: '/sales/invoices' }, { label: 'Sales Returns', path: '/sales/returns' }] },
  { label: 'Job Work', icon: 'wrench', children: [{ label: 'Job Work Given', path: '/jobwork/given' }, { label: 'Job Work Received', path: '/jobwork/received' }] },
  { label: 'Accounts & Payments', icon: 'wallet', children: [{ label: 'Receivables', path: '/accounts/receivables' }, { label: 'Payables', path: '/accounts/payables' }, { label: 'Payments', path: '/accounts/payments' }, { label: 'Expenses', path: '/accounts/expenses' }] },
  { label: 'Reports', icon: 'chart', path: '/reports' },
  { label: 'Masters & Settings', icon: 'settings', path: '/masters' },
];
const QUICK = [
  { label: 'New Onion Purchase', to: '/purchase/onion?new=1' }, { label: 'New Outside Purchase', to: '/purchase/outside?new=1' }, { label: 'New Yard Entry', to: '/yard?new=1' },
  { label: 'New Processing Batch', to: '/production/batches?new=1' }, { label: 'New Sales Invoice', to: '/sales/invoices?new=1' }, { label: 'Record Payment', to: '/accounts/payments?new=1' }, { label: 'Add Expense', to: '/accounts/expenses?new=1' },
];
const titleFor = (path: string) => {
  for (const n of NAV) { if (n.path === path) return n.label; for (const c of n.children || []) if (c.path === path) return c.label; }
  return 'RAM FOODS';
};

export function Layout() {
  const loc = useLocation(); const nav = useNavigate(); const s = useSettings();
  const db = useDB();
  const pendingCount = db.yardEntries.filter((y) => y.qtyReceivedKg === undefined).length + db.cheques.filter((c) => c.status === 'Issued' || c.status === 'Pending').length + buildLedger(db).filter((d) => d.outstanding > 0.005).length;
  const [open, setOpen] = useState(false);
  const [quick, setQuick] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  useEffect(() => { setOpen(false); setQuick(false); window.scrollTo(0, 0); }, [loc.pathname]);
  useEffect(() => { document.title = `${titleFor(loc.pathname)} · ${s.company.name}`; }, [loc.pathname, s.company.name]);
  const DEFAULT_OPEN = ['Purchase Management', 'Production & Processing', 'Inventory Management', 'Broker Management', 'Sales Management'];
  const isOpen = (n: NavItem) => expanded[n.label] ?? (DEFAULT_OPEN.includes(n.label) || !!n.children?.some((c) => c.path === loc.pathname));
  return (
    <div className="app">
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="brand-row"><Logo /><div><div className="brand-name">{s.company.name}</div><div className="brand-tag">Growing Together</div></div></div>
        <nav>
          {NAV.map((n) => n.children ? (
            <div key={n.label} className="nav-group">
              <button className={`nav-item ${n.children.some((c) => c.path === loc.pathname) ? 'active-parent' : ''}`} onClick={() => setExpanded({ ...expanded, [n.label]: !isOpen(n) })}>
                <Icon name={n.icon} /><span>{n.label}</span><Icon name="down" size={14} className={`caret ${isOpen(n) ? 'rot' : ''}`} />
              </button>
              {isOpen(n) && <div className="nav-sub">{n.children.map((c) => <NavLink key={c.path} to={c.path} className={({ isActive }) => `nav-sub-item ${isActive ? 'active' : ''}`}>{c.label}</NavLink>)}</div>}
            </div>
          ) : (
            <NavLink key={n.label} to={n.path!} end className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}><Icon name={n.icon} /><span>{n.label}</span></NavLink>
          ))}
        </nav>
        <div className="side-foot">{s.company.name} · {fmtDate(todayStr())}</div>
      </aside>
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" onClick={() => setOpen(true)} aria-label="Menu"><Icon name="menu" /></button>
          <GlobalSearch />
          <div className="grow" />
          <div className="quick">
            <button className="btn btn-primary btn-sm" onClick={() => setQuick(!quick)}><Icon name="plus" size={16} />Quick Add</button>
            {quick && <><div className="scrim transparent" onClick={() => setQuick(false)} /><div className="quick-menu">{QUICK.map((q) => <button key={q.to} onClick={() => nav(q.to)}>{q.label}</button>)}</div></>}
          </div>
          <button className="icon-btn bell" aria-label="Notifications" onClick={() => nav('/accounts/payables')}><Icon name="bell" size={22} />{pendingCount > 0 && <i>{pendingCount > 99 ? '99+' : pendingCount}</i>}</button>
          <div className="user-chip"><img className="avatar" src="/img/avatar.jpg" alt="" /><span className="uc-meta"><b>Admin User</b><span>Administrator</span></span><Icon name="down" size={16} /></div>
        </header>
        <main className="content"><Outlet /></main>
      </div>
    </div>
  );
}

/** Opens a form when a page is reached with ?new=1 (used by Quick Add and dashboard shortcuts). */
export function useOpenNew(open: () => void) {
  const loc = useLocation(); const nav = useNavigate();
  useEffect(() => {
    if (new URLSearchParams(loc.search).get('new') === '1') { open(); nav(loc.pathname, { replace: true }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loc.search]);
}

function GlobalSearch() {
  const nav = useNavigate(); const ref = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState(''); const [open, setOpen] = useState(false);
  useEffect(() => { const h = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); ref.current?.focus(); } }; document.addEventListener('keydown', h); return () => document.removeEventListener('keydown', h); }, []);
  const items = NAV.flatMap((n) => n.children ? n.children.map((c) => ({ label: c.label, group: n.label, path: c.path })) : [{ label: n.label, group: '', path: n.path! }]);
  const res = q.trim() ? items.filter((i) => (i.label + ' ' + i.group).toLowerCase().includes(q.toLowerCase())).slice(0, 8) : [];
  return (
    <div className="gsearch">
      <div className="search"><Icon name="search" size={16} /><input ref={ref} placeholder="Search across modules... (Ctrl + K)" value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onBlur={() => setTimeout(() => setOpen(false), 150)} onFocus={() => setOpen(true)} /></div>
      {open && res.length > 0 && <div className="gresults">{res.map((r) => <button key={r.path} onMouseDown={() => { nav(r.path); setQ(''); }}>{r.label}<small>{r.group}</small></button>)}</div>}
    </div>
  );
}

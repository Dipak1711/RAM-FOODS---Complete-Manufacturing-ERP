import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Icon, Logo } from './Icon';
import { getUiPref, setUiPref, useDB, useSettings } from '../core/store';
import { buildLedger } from '../core/ledger';
import { ROLES, canAccess, canSeeTab, levelOf, logout, useAuth } from '../core/auth';

const SIDE_MIN = 200, SIDE_MAX = 420, SIDE_DEFAULT = 290;
export interface NavItem { label: string; icon: string; path?: string; children?: { label: string; path: string }[] }
export const NAV: NavItem[] = [
  { label: 'Dashboard', icon: 'home', path: '/' },
  { label: 'Purchase Management', icon: 'cart', children: [{ label: 'Onion Purchase', path: '/purchase/onion' }, { label: 'Finished Goods Purchase', path: '/purchase/outside' }, { label: 'Purchase Invoices', path: '/purchase/invoices' }] },
  { label: 'Production & Processing', icon: 'factory', children: [{ label: 'Processing Batches', path: '/production/batches' }, { label: 'Production Reports', path: '/production/reports' }] },
  { label: 'Inventory Management', icon: 'box', children: [{ label: 'Stock Overview', path: '/inventory/stock' }, { label: 'Godown Management', path: '/inventory/godowns' }, { label: 'Stock Movements', path: '/inventory/movements' }, { label: 'Stock Transfer', path: '/inventory/transfer' }] },
  { label: 'Broker Management', icon: 'users', children: [{ label: 'Brokers', path: '/brokers/list' }, { label: 'Brokerage Ledger', path: '/brokers/ledger' }] },
  { label: 'Sales Management', icon: 'tag', children: [{ label: 'Sales Orders', path: '/sales/orders' }, { label: 'Sales Invoices', path: '/sales/invoices' }, { label: 'Sales Returns', path: '/sales/returns' }] },
  { label: 'Job Work', icon: 'wrench', children: [{ label: 'Job Work Given', path: '/jobwork/given' }, { label: 'Job Work Received', path: '/jobwork/received' }] },
  { label: 'Accounting', icon: 'database', children: [
    { label: 'Accounting Dashboard', path: '/accounting' }, { label: 'Account Vouchers', path: '/accounting/vouchers' }, { label: 'Accounts', path: '/accounting/accounts' },
    { label: 'Ledger', path: '/accounting/ledger' }, { label: 'Accounting Report', path: '/accounting/report' }] },
  { label: 'Reports', icon: 'chart', path: '/reports' },
  { label: 'Master & Settings', icon: 'settings', children: [
    { label: 'Access Control', path: '/settings/access' }, { label: 'Drop-down Lists', path: '/settings/lists' }, { label: 'Company & Billing', path: '/settings/company' }, { label: 'Users', path: '/settings/users' }, { label: 'Backup & Data', path: '/settings/backup' }] },
];
const CHILD_ICON: Record<string, string> = {
  '/purchase/onion': 'cart', '/purchase/outside': 'truck', '/purchase/invoices': 'receipt', '/production/batches': 'factory', '/production/reports': 'chart',
  '/inventory/stock': 'box', '/inventory/godowns': 'yard', '/inventory/movements': 'swap', '/inventory/transfer': 'truck', '/brokers/list': 'users', '/brokers/ledger': 'database',
  '/sales/orders': 'file', '/sales/invoices': 'receipt', '/sales/returns': 'undo', '/jobwork/given': 'wrench', '/jobwork/received': 'download',
  '/settings/customers': 'users', '/settings/brokers': 'users', '/settings/jobWorkCompanies': 'wrench', '/settings/products': 'box', '/settings/onionTypes': 'leaf', '/settings/godowns': 'yard', '/settings/units': 'bars', '/settings/access': 'settings', '/settings/lists': 'filter', '/settings/company': 'file', '/settings/users': 'users', '/settings/backup': 'database', '/accounting': 'chart', '/accounting/vouchers': 'file', '/accounting/accounts': 'users', '/accounting/ledger': 'database', '/accounting/report': 'receipt',
};
// sub-pages that belong to a sidebar item (e.g. Bank Book lives under "Accounting Report")
const ACCT_REPORTS = ['day-book', 'cash-book', 'bank-book', 'receivable', 'payable', 'balance-sheet', 'profit-loss'];
const childFor = (pathname: string): string | undefined => {
  const hit = NAV.flatMap((n) => n.children || []).find((c) => c.path === pathname || (c.path !== '/accounting' && pathname.startsWith(c.path + '/')));
  if (hit) return hit.path;
  if (ACCT_REPORTS.some((r) => pathname === `/accounting/${r}`)) return '/accounting/report';
  return undefined;
};
const titleCase = (slug: string) => slug.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
/** Last breadcrumb for a page below a sidebar item, e.g. Accounting Report > Bank Book. */
const leafLabel = (pathname: string, childPath: string): string | undefined => {
  if (pathname === childPath) return undefined;
  const rest = pathname.slice(childPath.length).split('/').filter(Boolean);
  if (childPath === '/accounting/report') return titleCase(pathname.split('/').pop()!);
  if (childPath === '/accounting/vouchers') return rest[0] ? titleCase(rest[0]) : undefined;
  return undefined;
};
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('') || '?';
const titleFor = (path: string) => {
  for (const n of NAV) { if (n.path === path) return n.label; for (const c of n.children || []) if (c.path === path) return c.label; }
  return 'RAM FOODS';
};

export function Layout() {
  const loc = useLocation(); const nav = useNavigate(); const s = useSettings();
  const db = useDB();
  const { me } = useAuth();
  const role = me?.role;
  const navItems = NAV.map((n) => (n.children ? { ...n, children: n.children.filter((c) => canAccess(role, c.path) && (!c.path.startsWith('/settings/') || canSeeTab(role, c.path.split('/')[2]))) } : n))
    .filter((n) => (n.children ? n.children.length > 0 : canAccess(role, n.path!)));
  const pendingCount = buildLedger(db).filter((d) => d.outstanding > 0.005).length;
  const trail: { label: string; to?: string }[] = [];
  for (const n of NAV) {
    if (n.path && n.path === loc.pathname && n.path !== '/') trail.push({ label: n.label });
    const c = n.children?.find((k) => k.path === childFor(loc.pathname));
    if (c) {
      const leaf = leafLabel(loc.pathname, c.path);
      trail.push({ label: n.label, to: n.children![0].path }, { label: c.label, to: c.path });
      if (leaf) trail.push({ label: leaf });
    }
  }
  const [open, setOpen] = useState(false);
  const [sideW, setSideW] = useState(() => { const v = Number(getUiPref('sidebar_w')); return v >= SIDE_MIN && v <= SIDE_MAX ? v : SIDE_DEFAULT; });
  const [resizing, setResizing] = useState(false);
  useEffect(() => { document.documentElement.style.setProperty('--side', `${sideW}px`); }, [sideW]);
  const startResize = (e: React.PointerEvent) => {
    e.preventDefault(); setResizing(true);
    const move = (ev: PointerEvent) => setSideW(Math.max(SIDE_MIN, Math.min(SIDE_MAX, Math.round(ev.clientX))));
    const up = (ev: PointerEvent) => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); setResizing(false); setUiPref('sidebar_w', String(Math.max(SIDE_MIN, Math.min(SIDE_MAX, Math.round(ev.clientX))))); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  const resetSide = () => { setSideW(SIDE_DEFAULT); setUiPref('sidebar_w', String(SIDE_DEFAULT)); };
  const led = buildLedger(db).filter((d) => d.outstanding > 0.005);
  const badges: Record<string, number> = {
    '/purchase/invoices': led.filter((d) => d.refType === 'purchase').length,
    '/sales/invoices': led.filter((d) => d.refType === 'sale').length,
    '/brokers/ledger': led.filter((d) => d.refType === 'brokerage').length,
    '/accounting/receivable': led.filter((d) => d.direction === 'receivable').length,
    '/accounting/payable': led.filter((d) => d.direction === 'payable').length,
    '/jobwork/given': led.filter((d) => d.refType === 'jobGiven').length,
    '/jobwork/received': led.filter((d) => d.refType === 'jobReceived').length,
    '/inventory/transfer': 0,
  };
  const [userMenu, setUserMenu] = useState(false);
  useEffect(() => {
    if (!userMenu) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setUserMenu(false); };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, [userMenu]);
  const signOut = () => { setUserMenu(false); logout(); nav('/login', { replace: true }); };
  const [openGroup, setOpenGroup] = useState<string | null | undefined>(undefined); // undefined = follow current page; one group open at a time
  useEffect(() => { setOpen(false); setOpenGroup(undefined); window.scrollTo(0, 0); }, [loc.pathname]);
  useEffect(() => { document.title = `${titleFor(loc.pathname)} · ${s.company.name}`; }, [loc.pathname, s.company.name]);
  const isOpen = (n: NavItem) => openGroup === undefined ? !!n.children?.some((c) => c.path === childFor(loc.pathname)) : openGroup === n.label;
  return (
    <div className={`app ${resizing ? 'is-resizing' : ''}`}>
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="brand-row"><Logo size={40} /><div><div className="brand-name">{s.company.name}</div><div className="brand-tag">ERP SUITE</div></div></div>
        <nav>
          {navItems.map((n, gi) => {
            const kids = n.children;
            const groupActive = kids ? kids.some((c) => c.path === loc.pathname) : n.path === loc.pathname;
            if (!kids) {
              const dash = n.path === '/';
              return (
                <NavLink key={n.label} to={n.path!} end className={({ isActive }) => `sb-head ${dash ? 'sb-pill' : ''} ${isActive ? 'active' : ''}`}>
                  <span className="sb-tile"><Icon name={n.icon} size={17} /></span><span className="sb-label">{n.label}</span>
                </NavLink>
              );
            }
            const o = isOpen(n);
            return (
              <div key={n.label} className="nav-group">
                <button className={`sb-head ${groupActive ? 'group-active' : ''}`} onClick={() => setOpenGroup(o ? null : n.label)}>
                  <span className="sb-tile"><Icon name={n.icon} size={17} /></span><span className="sb-label">{n.label}</span>
                  <Icon name={o ? 'down' : 'chevron'} size={16} className="sb-caret" />
                </button>
                {o && <div className="sb-sub">{kids.map((c, i) => (
                  <NavLink key={c.path} to={c.path} end={c.path === '/accounting'} className={() => `sb-item t${(gi + i) % 6} ${childFor(loc.pathname) === c.path ? 'active' : ''}`}>
                    <span className="sb-ico"><Icon name={CHILD_ICON[c.path] || 'file'} size={17} /></span><span className="sb-label">{c.label}</span>{badges[c.path] > 0 && <span className="sb-badge">{badges[c.path]}</span>}
                  </NavLink>
                ))}</div>}
              </div>
            );
          })}
        </nav>
        <div className={`sb-resizer ${resizing ? 'on' : ''}`} onPointerDown={startResize} onDoubleClick={resetSide} title="Drag to resize • double-click to reset" role="separator" aria-orientation="vertical" />
      </aside>
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" onClick={() => setOpen(true)} aria-label="Menu"><Icon name="menu" /></button>
          <GlobalSearch />
          <div className="grow" />
          {canAccess(role, '/accounting/payable') && <button className="icon-btn bell" aria-label="Notifications" onClick={() => nav('/accounting/payable')}><Icon name="bell" size={22} />{pendingCount > 0 && <i>{pendingCount > 99 ? '99+' : pendingCount}</i>}</button>}
          <div className="quick user-wrap">
            <button type="button" className="user-chip" aria-haspopup="menu" aria-expanded={userMenu} onClick={() => setUserMenu(!userMenu)}><span className="avatar">{initials(me?.name || '')}</span><span className="uc-meta"><b>{me?.name}</b><span>{role ? ROLES[role].label : ''}</span></span><Icon name="down" size={16} /></button>
            {userMenu && <><div className="scrim transparent" onClick={() => setUserMenu(false)} /><div className="quick-menu user-menu" role="menu">
              <div className="um-head"><span className="avatar">{initials(me?.name || '')}</span><div><b>{me?.name}</b><small>{role ? ROLES[role].label : ''} · @{me?.username}</small></div></div>
              {role === 'admin' && <button role="menuitem" onClick={() => { setUserMenu(false); nav('/settings/users'); }}><Icon name="users" size={16} />Manage Users &amp; Roles</button>}
              <button role="menuitem" onClick={signOut}><Icon name="swap" size={16} />Switch Role</button>
              <button role="menuitem" className="um-logout" onClick={signOut}><Icon name="undo" size={16} />Log Out</button>
            </div></>}
          </div>
        </header>
        <main className="content">
          {trail.length > 0 && <nav className="crumbs" aria-label="Breadcrumb"><NavLink to="/" className="crumb-home"><Icon name="home" size={14} /></NavLink>{trail.map((t, i) => <span key={i} className="crumb-part"><Icon name="chevron" size={13} />{t.to && i < trail.length - 1 ? <NavLink to={t.to}>{t.label}</NavLink> : <b>{t.label}</b>}</span>)}</nav>}
          {canAccess(role, loc.pathname) ? <div className={levelOf(role, loc.pathname) === 'read' ? 'readonly-page' : ''}>{levelOf(role, loc.pathname) === 'read' && <div className="ro-banner"><Icon name="eye" size={16} />You have view-only access to this page.</div>}<Outlet /></div> : <NoAccess roleLabel={role ? ROLES[role].label : ''} />}
        </main>
      </div>
    </div>
  );
}

function NoAccess({ roleLabel }: { roleLabel: string }) {
  const nav = useNavigate();
  return (
    <div className="card no-access">
      <Icon name="alert" size={30} />
      <h2>You don't have access to this page</h2>
      <p className="muted">Your role ({roleLabel}) can't open this module. Ask the Administrator if you need it, or switch to another user.</p>
      <button className="btn btn-primary" onClick={() => nav('/')}>Go to Dashboard</button>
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

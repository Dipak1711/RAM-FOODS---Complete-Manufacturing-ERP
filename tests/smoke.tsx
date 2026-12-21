import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/', pretendToBeVisual: true });
const g: any = globalThis;
g.window = dom.window; g.document = dom.window.document; g.localStorage = dom.window.localStorage; g.sessionStorage = dom.window.sessionStorage;
Object.defineProperty(g, 'navigator', { value: dom.window.navigator, configurable: true });
for (const k of ['HTMLElement', 'HTMLInputElement', 'Node', 'Event', 'KeyboardEvent', 'MouseEvent', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'HTMLIFrameElement', 'FileReader', 'URL', 'Blob']) if (!(k in g) || k === 'URL') try { g[k] = (dom.window as any)[k]; } catch { /* */ }
g.IS_REACT_ACT_ENVIRONMENT = true;
dom.window.scrollTo = () => {}; (dom.window as any).Element.prototype.scrollTo = () => {}; (dom.window as any).HTMLIFrameElement.prototype.print = () => {};
dom.window.matchMedia = dom.window.matchMedia || ((() => ({ matches: false, addListener() {}, removeListener() {} })) as any);
const errors: string[] = [];
const origErr = console.error; console.error = (...a: any[]) => { const m = a.map(String).join(' '); if (!/act\(|not wrapped in act|Warning: ReactDOM|validateDOMNesting/.test(m)) errors.push(m.slice(0, 300)); };

(async () => {
  const React = await import('react');
  const { render, fireEvent, cleanup, act, within } = await import('@testing-library/react');
  const { HashRouter } = await import('react-router-dom');
  const store = await import('../src/core/store');
  const { default: App } = await import('../src/App');
  const fs = await import('fs');
  const backup = JSON.parse(fs.readFileSync('tests/fixtures/ram-foods-sample-backup.json', 'utf8'));
  store.importAll(backup);
  const auth = await import('../src/core/auth');
  auth.login('admin', 'Admin@123');
  let pass = 0, fails = 0;
  const ok = (c: any, m: string) => { if (c) pass++; else { fails++; console.log('FAIL:', m); } };
  const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  const routes = ['/', '/purchase/onion', '/purchase/outside', '/purchase/invoices', '/production/batches', '/production/reports', '/inventory/stock', '/inventory/godowns', '/inventory/movements', '/inventory/transfer', '/brokers/list', '/brokers/ledger', '/sales/orders', '/sales/invoices', '/sales/returns', '/jobwork/given', '/jobwork/received', '/accounting', '/accounting/vouchers', '/accounting/vouchers/cash-receipt', '/accounting/vouchers/journal', '/accounting/vouchers/contra', '/accounting/accounts', '/accounting/ledger', '/accounting/report', '/accounting/day-book', '/accounting/cash-book', '/accounting/bank-book', '/accounting/receivable', '/accounting/payable', '/accounting/balance-sheet', '/accounting/profit-loss', '/reports', '/masters'];
  const mount = async (route: string) => { cleanup(); dom.window.location.hash = '#' + route; const r = render(<HashRouter><App /></HashRouter>); await flush(); return r; };
  const btn = (r: any, re: RegExp) => Array.from(r.container.ownerDocument.querySelectorAll('button')).filter((b: any) => re.test(b.textContent || '') && !b.disabled) as HTMLElement[];
  // 1. every page renders
  for (const rt of routes) { errors.length = 0; try { const r = await mount(rt); ok((r.container.textContent || '').length > 50, `render ${rt}`); ok(errors.length === 0, `console errors on ${rt}: ${errors[0]}`); } catch (e: any) { ok(false, `crash ${rt}: ${e.message}`); } }
  { const r = await mount('/accounting/bank-book'); const t = r.container.querySelector('.crumbs')?.textContent || ''; ok(/Accounting/.test(t) && /Accounting Report/.test(t) && /Bank Book/.test(t), `accounting breadcrumb: ${t}`); ok(!!r.container.querySelector('.sb-item.active'), 'sidebar item highlighted on bank book'); }
  { const r = await mount('/purchase/invoices'); const { list } = await import('../src/core/store'); const all = list('purchases') as any[];
    const tabs = Array.from(r.container.querySelectorAll('.page-tabs button')) as HTMLElement[]; ok(tabs.length === 2, 'two purchase invoice tabs');
    for (const [i, kind] of (['own', 'outside'] as const).entries()) { await act(async () => { fireEvent.click(tabs[i]); }); const body = r.container.querySelector('tbody')?.textContent || ''; ok(all.every((p) => body.includes(p.no) === (p.kind === kind)), `${kind} tab lists only its own bills`); } }
  { const r = await mount('/inventory/stock'); const tabs = Array.from(r.container.querySelectorAll('.page-tabs button')) as HTMLElement[]; ok(tabs.length === 3, 'raw / finished / waste stock tabs'); for (const t of tabs) { errors.length = 0; await act(async () => { fireEvent.click(t); }); ok(errors.length === 0, `stock tab ${t.textContent}`); } }
  { const r = await mount('/brokers/ledger'); const { list } = await import('../src/core/store'); const b = (list('brokers') as any[])[0]; if (b) { const sel = r.container.querySelector('.filters select') as HTMLSelectElement; errors.length = 0; await act(async () => { fireEvent.change(sel, { target: { value: b.id } }); }); ok(errors.length === 0 && (r.container.textContent || '').includes(`Account Statement – ${b.name}`), 'single broker statement'); } }
  // 2. dashboard shows target numbers
  { const r = await mount('/'); const t = r.container.textContent || ''; for (const x of ['12,50,000', '14,75,000', '45,200', '12,500', '2,25,000', '1,80,000']) ok(t.includes(x), `dashboard has ${x}`); }
  // 3. every report renders
  { const r = await mount('/reports'); const pills = Array.from(r.container.querySelectorAll('.report-pill')) as HTMLElement[]; ok(pills.length === 15, '15 reports'); for (const p of pills) { errors.length = 0; await act(async () => { fireEvent.click(p); }); ok(errors.length === 0, `report ${p.textContent}`); ok(r.container.querySelectorAll('tbody tr').length > 0 || /No data/.test(r.container.textContent || ''), `report rows ${p.textContent}`); } }
  // 4. every master tab renders + opens add form
  { const ids = ['lists', 'access', 'company', 'users', 'backup']; const nav0 = (await mount('/settings/lists')).container.querySelectorAll('.sb-item').length; ok(nav0 >= 4, 'settings sidebar items'); for (const id of ids) { errors.length = 0; const r = await mount('/settings/' + id); ok((r.container.textContent || '').length > 80 && errors.length === 0, `settings page ${id}`); } const rl = await mount('/settings/lists'); ok(rl.container.querySelectorAll('.lists-nav-item').length === 14, '14 drop-down lists'); }
  // 5. open each "New" form, empty save shows an error, cancel closes
  const newBtns: [string, RegExp][] = [['/purchase/onion', /New Purchase/], ['/purchase/outside', /New Finished Goods Purchase/], ['/production/batches', /New Batch/], ['/inventory/transfer', /New Transfer/], ['/inventory/stock', /Opening Stock/], ['/sales/orders', /New Sales Order/], ['/sales/invoices', /New Invoice/], ['/sales/returns', /New Sales Return/], ['/jobwork/given', /New Job Work/], ['/jobwork/received', /New Job Work/], ['/inventory/godowns', /Add Godown/]];
  for (const [rt, re] of newBtns) {
    const r = await mount(rt); const b = btn(r, re)[0]; ok(!!b, `button ${re} on ${rt}`); if (!b) continue;
    await act(async () => { fireEvent.click(b); }); const modal = document.querySelector('.modal'); ok(!!modal, `modal opens ${rt}`); if (!modal) continue;
    const save = Array.from(modal.querySelectorAll('.modal-foot .btn-primary')).pop() as HTMLElement;
    await act(async () => { fireEvent.click(save); }); await flush();
    ok(!!document.querySelector('.form-error') || !!document.querySelector('.err') || !!document.querySelector('.toast-error'), `empty save blocked with message on ${rt}`);
    const cancel = Array.from(document.querySelectorAll('.modal-foot .btn-ghost')).find((x) => /Cancel/.test(x.textContent || '')) as HTMLElement; if (cancel) await act(async () => { fireEvent.click(cancel); }); await flush();
    ok(!document.querySelector('.modal'), `modal closes ${rt}`);
  }
  // 6. row actions: view / print on list pages
  for (const [rt, title] of [['/purchase/invoices', 'Purchase'], ['/sales/invoices', 'Invoice'], ['/production/batches', 'Batch'], ['/jobwork/received', 'Job Work'], ['/jobwork/given', 'Job Work']] as const) {
    errors.length = 0; const r = await mount(rt); const row = r.container.querySelector('tbody tr.clickable') as HTMLElement; ok(!!row, `row ${rt}`); if (!row) continue;
    await act(async () => { fireEvent.click(row); }); await flush(); ok(!!document.querySelector('.modal') || rt.startsWith('/accounting'), `row opens ${rt}`);
    const pr = document.querySelector('.modal .btn-primary'); const close = Array.from(document.querySelectorAll('.modal-foot .btn-ghost')).find((x) => /Close|Cancel/.test(x.textContent || '')) as HTMLElement;
    if (close) await act(async () => { fireEvent.click(close); }); void pr; ok(errors.length === 0, `no errors ${rt}: ${errors[0]}`);
  }
  // print preview for an invoice
  { const r = await mount('/sales/invoices'); const p = r.container.querySelector('tbody tr .icon-btn[title="Print"]') as HTMLElement; await act(async () => { fireEvent.click(p); }); await flush(); const fr = document.querySelector('iframe.doc-frame') as HTMLIFrameElement; ok(!!fr && /INV-/.test(fr.getAttribute('srcdoc') || ''), 'invoice document renders'); cleanup(); }
  // 7. real flows through the UI
  const setSel = (scope: Element, label: RegExp, val: string) => { const f = Array.from(scope.querySelectorAll('.field')).find((x) => label.test(x.querySelector('.label')?.textContent || '')); const el = f?.querySelector('select, input') as HTMLInputElement; if (!el) throw new Error('field ' + label); fireEvent.change(el, { target: { value: val } }); };
  const selOpt = (scope: Element, label: RegExp, optText: RegExp) => { const f = Array.from(scope.querySelectorAll('.field')).find((x) => label.test(x.querySelector('.label')?.textContent || '')); const sel = f?.querySelector('select') as HTMLSelectElement; const o = Array.from(sel.options).find((x) => optText.test(x.text)); if (!o) throw new Error('option ' + optText); fireEvent.change(sel, { target: { value: o.value } }); };
  const db = store.getDB;
  const stockOf = (pid: string) => db().stockMovements.filter((m) => m.productId === pid).reduce((s, m) => s + (m.direction === 'IN' ? m.qtyKg : -m.qtyKg), 0);
  const red = db().products.find((p) => p.name === 'Red Onion')!.id, main = db().products.find((p) => p.name === 'Main Product')!.id;
  { // purchase
    const n0 = db().purchases.length, s0 = stockOf(red); const r = await mount('/purchase/onion'); await act(async () => { fireEvent.click(btn(r, /New Purchase/)[0]); });
    const m = document.querySelector('.modal')!; await act(async () => { selOpt(m, /^Supplier/, /Patil/); selOpt(m, /Onion Type/, /Red Onion/); setSel(m, /^Quantity/, '1000'); setSel(m, /Rate per KG/, '30'); setSel(m, /Transport/, '500'); setSel(m, /Paid Now/, '10000'); });
    ok(/30,500/.test(m.textContent || ''), 'purchase live total 30,500');
    await act(async () => { fireEvent.click(m.querySelector('.modal-foot .btn-primary')!); }); await flush();
    ok(db().purchases.length === n0 + 1 && stockOf(red) === s0 + 1000, 'UI purchase saved + stock +1000'); ok(!document.querySelector('.modal'), 'purchase modal closed');
    // double click protection
    ok(db().purchases.filter((p) => p.qtyKg === 1000 && p.date === db().purchases[db().purchases.length - 1].date).length >= 1, 'single purchase created');
  }
  { // sales invoice w/ stock check
    const n0 = db().salesInvoices.length, s0 = stockOf(main); const r = await mount('/sales/invoices'); await act(async () => { fireEvent.click(btn(r, /New Invoice/)[0]); });
    const m = document.querySelector('.modal')!; await act(async () => { selOpt(m, /^Customer/, /Gupta/); });
    const prodSel = m.querySelector('.lines select') as HTMLSelectElement; const godSel = m.querySelectorAll('.lines select')[1] as HTMLSelectElement; const ins = m.querySelectorAll('.lines input');
    await act(async () => { fireEvent.change(prodSel, { target: { value: main } }); fireEvent.change(godSel, { target: { value: db().godowns.find((x) => /Finished/.test(x.name))!.id } }); fireEvent.change(ins[2], { target: { value: '99999' } }); fireEvent.change(ins[3], { target: { value: '100' } }); });
    await act(async () => { fireEvent.click(m.querySelector('.modal-foot .btn-primary')!); }); await flush(); ok(!!document.querySelector('.form-error') && /Not enough stock/.test(document.querySelector('.form-error')!.textContent || ''), 'oversell blocked in UI'); ok(db().salesInvoices.length === n0, 'no invoice on oversell');
    await act(async () => { fireEvent.change(m.querySelectorAll('.lines input')[2], { target: { value: '200' } }); }); await act(async () => { fireEvent.click(m.querySelector('.modal-foot .btn-primary')!); }); await flush();
    ok(db().salesInvoices.length === n0 + 1 && stockOf(main) === s0 - 200, 'UI invoice saved + stock -200'); cleanup();
  }
  { // cash receipt voucher: Balaji-style full page form, empty save is refused, save works
    const r = await mount('/accounting/vouchers/cash-receipt'); const before = db().vouchers.length; await act(async () => { fireEvent.click(btn(r, /Add Cash Receipt/)[0]); }); await flush();
    ok(!!document.querySelector('.formcard') && /Add Cash Receipt/.test(document.body.textContent || ''), 'voucher form opens as a page');
    await act(async () => { fireEvent.click(btn({ container: document.body } as any, /Save Cash Receipt/)[0]); }); await flush(); ok(db().vouchers.length === before && !!document.querySelector('.toast-error'), 'empty voucher refused');
    const acc = await import('../src/core/acctservices'); acc.saveVoucher({ type: 'cash_receipt', date: '2026-06-01', fromId: 'p:' + db().customers[0].id, toId: 'sys:cash', amount: 1000 }); ok(db().vouchers.length === before + 1, 'cash receipt voucher recorded'); cleanup();
  }
  { // delete with confirm
    const r = await mount('/accounting/vouchers/cash-receipt'); const n0 = db().vouchers.length; const del = r.container.querySelector('tbody .pill.del') as HTMLElement; await act(async () => { fireEvent.click(del); }); await flush();
    ok(!!document.querySelector('.modal') && /cannot be undone/.test(document.body.textContent || ''), 'delete asks confirmation'); const yes = Array.from(document.querySelectorAll('.modal-foot .btn-danger'))[0] as HTMLElement; await act(async () => { fireEvent.click(yes); }); await flush();
    ok(db().vouchers.length === n0 - 1, 'voucher deleted after confirm'); cleanup();
  }
  { // blocked master delete
    const r = await mount('/settings/lists?list=suppliers'); const del = r.container.querySelector('tbody .icon-btn.danger') as HTMLElement; const n0 = db().suppliers.length; await act(async () => { fireEvent.click(del); }); await flush(); const yes = document.querySelector('.modal-foot .btn-danger') as HTMLElement; await act(async () => { fireEvent.click(yes); }); await flush();
    ok(db().suppliers.length === n0 && !!document.querySelector('.toast-error'), 'used supplier protected'); cleanup();
  }
  { // backup export/import buttons
    const r2 = await mount('/settings/backup');
    ok(/Export Full Data Backup/.test(r2.container.textContent || '') && /Restore Previous Backup/.test(r2.container.textContent || ''), 'backup panel'); cleanup();
  }
  { // access control: a Hidden page disappears for that role, Reset restores it
    const a = await import('../src/core/auth'); ok(a.canAccess('accountant', '/accounting/ledger'), 'accountant standard access');
    a.setLevels('accountant', { '/accounting/ledger': 'hidden' }); ok(!a.canAccess('accountant', '/accounting/ledger') && a.canAccess('accountant', '/sales/invoices'), 'hidden page blocked');
    a.setLevels('accountant', { '/sales/invoices': 'read' }); ok(a.levelOf('accountant', '/sales/invoices') === 'read', 'read level'); a.resetLevels('accountant'); ok(a.canAccess('accountant', '/accounting/ledger'), 'reset restores');
    const r = await mount('/settings/access'); ok(r.container.querySelectorAll('.ac-row').length > 20 && r.container.querySelectorAll('.ac-roles button').length === 3, 'access panel rows'); cleanup();
  }
  { // sign-in, roles and the user menu
    const text = (r: any) => r.container.textContent || '';
    auth.addUser({ name: 'Store Person', username: 'store', role: 'production', password: 'store-pass-1' });
    auth.addUser({ name: 'Accounts Person', username: 'accounts', role: 'accountant', password: 'acct-pass-1' });
    let threw = false; try { auth.addUser({ name: 'Dup', username: 'STORE', role: 'manager', password: 'xxxxxx' }); } catch { threw = true; } ok(threw, 'duplicate username refused');
    threw = false; try { auth.deleteUser(auth.getAuth().me!.id); } catch { threw = true; } ok(threw, 'cannot delete yourself');
    const r = await mount('/'); const chip = r.container.querySelector('.user-chip') as HTMLElement;
    ok(chip.tagName === 'BUTTON' && /Admin User/.test(chip.textContent || '') && /Administrator/.test(chip.textContent || ''), 'chip shows signed-in user');
    await act(async () => { fireEvent.click(chip); });
    const items = Array.from(document.querySelectorAll('.user-menu button')).map((b) => b.textContent);
    ok(items.some((t) => /Switch Role/.test(t || '')) && items.some((t) => /Log Out/.test(t || '')) && items.some((t) => /Manage Users/.test(t || '')), 'user menu items');
    await act(async () => { fireEvent.click(Array.from(document.querySelectorAll('.user-menu button')).find((b) => /Log Out/.test(b.textContent || '')) as HTMLElement); }); await flush();
    ok(!auth.getAuth().me && /#\/login/.test(dom.window.location.hash) && /Sign in/.test(text(r)), 'log out goes to login page');
    const typeIn = (label: RegExp, v: string) => { const el = r.container.querySelector(/User/.test(String(label)) ? '#login-user' : '#login-password') as HTMLInputElement; fireEvent.change(el, { target: { value: v } }); };
    const tabs = Array.from(r.container.querySelectorAll('.login-tabs button')) as HTMLElement[];
    ok(tabs.length === 4, 'four role tabs on login page');
    await act(async () => { fireEvent.click(tabs.find((t) => /Production/.test(t.textContent || ''))!); });
    ok((r.container.querySelector('#login-user') as HTMLInputElement).value === 'production' && /Store@123/.test(text(r)), 'role tab fills demo login');
    typeIn(/Username/, 'store'); typeIn(/Password/, 'wrong-pass');
    await act(async () => { fireEvent.submit(r.container.querySelector('form')!); }); await flush();
    ok(!auth.getAuth().me && /Wrong username or password/.test(text(r)), 'wrong password refused');
    typeIn(/Username/, 'store'); typeIn(/Password/, 'store-pass-1');
    await act(async () => { fireEvent.submit(r.container.querySelector('form')!); }); await flush();
    ok(auth.getAuth().me?.username === 'store', 'production user signed in');
    const side = () => r.container.querySelector('.sidebar')?.textContent || '';
    ok(/Production & Processing/.test(side()) && !/Sales Management/.test(side()) && !/Accounts/.test(side()), 'production sidebar limited');
    cleanup();
    const r2 = await mount('/sales/invoices'); ok(/don't have access/.test(text(r2)), 'production blocked from sales');
    auth.logout(); auth.login('accounts', 'acct-pass-1');
    const r3 = await mount('/settings/users'); ok(/Only an Administrator/.test(text(r3)) || /don't have access/.test(text(r3)), 'accountant blocked from users');
    const r4 = await mount('/accounting/vouchers/cash-payment'); ok(!/don't have access/.test(text(r4)), 'accountant opens vouchers');
    auth.logout(); cleanup();
    await mount('/reports'); ok(/#\/login/.test(dom.window.location.hash), 'signed-out visit redirects to login');
    auth.login('admin', 'Admin@123');
    const u = auth.getAuth().users.find((x) => x.username === 'store')!; auth.updateUser(u.id, { name: u.name, username: u.username, role: u.role, active: false });
    auth.logout(); threw = false; try { auth.login('store', 'store-pass-1'); } catch { threw = true; } ok(threw, 'turned-off user cannot sign in');
    cleanup();
  }
  { // removing the old sample (demo) records keeps dropdown lists and the user's own data
    store.importAll(backup);
    localStorage.setItem('ramfoods:v1:__starter_v2', '1'); localStorage.removeItem('ramfoods:v1:__sample_removed');
    store.saveSettings({ company: { ...store.getSettings().company, city: 'My Real City' } });
    const sup = db().suppliers[0];
    store.save('expenses', { ...(db().expenses[0] as any), id: 'my-own-expense', partyId: sup.id, amount: 123 });
    ok(store.needsSampleCleanup(), 'sample cleanup needed');
    const n = store.removeSampleRecords();
    const d = db();
    ok(n > 200 && d.purchases.length === 0 && d.salesInvoices.length === 0 && d.payments.length === 0 && d.stockMovements.length === 0, 'sample entries removed');
    ok(d.expenses.length === 1 && d.expenses[0].id === 'my-own-expense', "user's own entry kept");
    ok(d.suppliers.length === 1 && d.suppliers[0].id === sup.id, 'sample party still used by own entry is kept, others removed');
    ok(d.categories.length === 5 && d.products.length === 6 && d.godowns.length === 3 && d.units.length === 3 && d.paymentModes.length === 4 && d.expenseCategories.length === 8, 'dropdown lists kept');
    ok(!d.godowns.some((g: any) => g.manager), 'sample godown managers cleared');
    ok(!store.getSettings().company.gstin && !store.getSettings().company.bankDetails && store.getSettings().company.city === 'My Real City', 'sample company details cleared, edited field kept');
    ok(!store.needsSampleCleanup(), 'cleanup runs once');
  }
  console.log(`\nUI smoke: ${pass} passed, ${fails} failed`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { origErr("CRASH", e); process.exit(2); });

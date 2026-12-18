import { useState } from 'react';
import { PageHeader, toast, toastError } from '../components/ui';
import { Icon } from '../components/Icon';
import { NAV } from '../components/Layout';
import { Level, ROLES, Role, resetLevels, setLevels, standardLevel, levelOf, useAuth } from '../core/auth';

const ROLE_LIST = (Object.keys(ROLES) as Role[]).filter((r) => r !== 'admin');
const LEVELS: { id: Level; label: string; icon: string }[] = [{ id: 'hidden', label: 'Hidden', icon: 'x' }, { id: 'read', label: 'Read', icon: 'eye' }, { id: 'write', label: 'Write', icon: 'edit' }];

interface PageRow { path: string; label: string }
const GROUPS: { label: string; pages: PageRow[] }[] = (() => {
  const main = NAV.filter((n) => !n.children && n.path).map((n) => ({ path: n.path!, label: n.label }));
  const groups = NAV.filter((n) => n.children).map((n) => ({ label: n.label, pages: n.children!.map((c) => ({ path: c.path, label: c.label })) }));
  return [{ label: 'Main Menu', pages: main }, ...groups, { label: 'Master & Settings', pages: [{ path: '/settings/access', label: 'Access Control' }] }].filter((g, i, a) => a.findIndex((x) => x.label === g.label) === i);
})();
const ALL = GROUPS.flatMap((g) => g.pages);

/** Settings → Access Control: pick a role, then set every page to Hidden, Read or Write. */
export function AccessControl() {
  const { access } = useAuth();
  const [role, setRole] = useState<Role>(ROLE_LIST[0]);
  const lvl = (p: string): Level => levelOf(role, p);
  const counts = { write: 0, read: 0, hidden: 0 };
  ALL.forEach((p) => counts[lvl(p.path)]++);
  const apply = (changes: Record<string, Level>) => {
    try { setLevels(role, { ...Object.fromEntries(ALL.map((p) => [p.path, lvl(p.path)])), ...changes }); } catch (e) { toastError(e); }
  };
  const setAll = (l: Level) => apply(Object.fromEntries(ALL.map((p) => [p.path, l])));
  const custom = !!access[role];
  return (
    <>
      <PageHeader eyebrow="Settings" title="Access Control" />
      <div className="card"><div className="card-body">
        <div className="ac-note"><Icon name="alert" size={18} /><span><b>Administrator</b> always has full access and cannot be changed, so nobody can lock the administrator out.</span></div>
        <div className="ac-roles" role="tablist">{ROLE_LIST.map((r) => <button key={r} role="tab" aria-selected={r === role} className={r === role ? 'on' : ''} onClick={() => setRole(r)}>{ROLES[r].label}</button>)}</div>
        <div className="ac-sum">
          <span className="ac-pill w"><i />{counts.write} Write</span><span className="ac-pill r"><i />{counts.read} Read</span><span className="ac-pill h"><i />{counts.hidden} Hidden</span>
          <span className="grow" />
          <button className="ac-reset" onClick={() => { try { resetLevels(role); toast(`${ROLES[role].label} reset to standard access.`); } catch (e) { toastError(e); } }} disabled={!custom}><Icon name="undo" size={16} />Reset to standard</button>
        </div>
        <div className="ac-head"><h3>Pages</h3><span>Set all: <button onClick={() => setAll('hidden')}>Hidden</button><button onClick={() => setAll('read')}>Read</button><button onClick={() => setAll('write')}>Write</button></span></div>
        <div className="ac-list">
          {GROUPS.map((g) => (
            <div key={g.label}>
              <div className="ac-group">{g.label}</div>
              {g.pages.map((p) => (
                <div key={p.path} className="ac-row">
                  <div><b>{p.label}</b>{standardLevel(role, p.path) !== lvl(p.path) && <small>changed from standard ({standardLevel(role, p.path)})</small>}</div>
                  <div className="ac-seg">{LEVELS.map((l) => <button key={l.id} className={lvl(p.path) === l.id ? 'on' : ''} onClick={() => apply({ [p.path]: l.id })}><Icon name={l.icon} size={15} />{l.label}</button>)}</div>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div></div>
    </>
  );
}

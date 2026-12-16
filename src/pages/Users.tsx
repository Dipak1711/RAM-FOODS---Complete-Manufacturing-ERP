import { useState } from 'react';
import { Icon } from '../components/Icon';
import { DataTable, Column } from '../components/DataTable';
import { Badge, Field, FormGrid, Input, Modal, RowActions, Select, confirmDelete, toast } from '../components/ui';
import { errMsg } from '../core/services';
import { fmtDateTime } from '../core/format';
import { PublicUser, ROLES, ROLE_OPTIONS, Role, addUser, deleteUser, setPassword, updateUser, useAuth } from '../core/auth';

/** Masters & Settings → Users (administrator only). */
export function UsersPanel() {
  const { users, me } = useAuth();
  const [editing, setEditing] = useState<PublicUser | null | undefined>(undefined);
  const [pwFor, setPwFor] = useState<PublicUser | null>(null);
  const cols: Column<PublicUser>[] = [
    { header: 'Name', text: (u) => u.name, render: (u) => <>{u.name}{u.id === me?.id && <span className="muted"> (you)</span>}</> },
    { header: 'Username', text: (u) => u.username },
    { header: 'Role', text: (u) => ROLES[u.role].label },
    { header: 'Status', text: (u) => (u.active ? 'Active' : 'Turned off'), render: (u) => <Badge tone={u.active ? 'green' : 'gray'}>{u.active ? 'Active' : 'Turned off'}</Badge> },
    { header: 'Added', text: (u) => fmtDateTime(u.createdAt) },
    {
      header: '', noExport: true, noSort: true, width: 120,
      render: (u) => <RowActions
        extra={<button className="icon-btn" title="Set new password" onClick={() => setPwFor(u)}><Icon name="settings" size={16} /></button>}
        onEdit={() => setEditing(u)}
        onDelete={u.id === me?.id ? undefined : () => confirmDelete(`${u.name} (${u.username})`, () => deleteUser(u.id), 'They will no longer be able to sign in.')} />,
    },
  ];
  const addBtn = (cls: string) => <button className={cls} onClick={() => setEditing(null)}><Icon name="plus" size={16} />Add User</button>;
  return (
    <>
      <div className="info-box">
        Each person signs in with their own username. Their role decides which modules they can open:
        <ul className="role-list">{(Object.keys(ROLES) as Role[]).map((r) => <li key={r}><b>{ROLES[r].label}:</b> {ROLES[r].desc}</li>)}</ul>
        Accounts are kept in this browser only. They are not part of data backups.
      </div>
      <DataTable rows={users} columns={cols} title="Users" exportName="Users" search={false} onRowClick={(u) => setEditing(u)}
        toolbar={addBtn('btn btn-primary btn-sm')} emptyTitle="No users yet" emptyAction={addBtn('btn btn-primary')} />
      {editing !== undefined && <UserForm user={editing || undefined} isMe={!!editing && editing.id === me?.id} onClose={() => setEditing(undefined)} />}
      {pwFor && <PasswordForm user={pwFor} onClose={() => setPwFor(null)} />}
    </>
  );
}

function UserForm({ user, isMe, onClose }: { user?: PublicUser; isMe: boolean; onClose: () => void }) {
  const [f, setF] = useState({ name: user?.name || '', username: user?.username || '', role: (user?.role || 'accountant') as Role, active: user ? user.active : true, password: '', confirm: '' });
  const [error, setError] = useState('');
  const set = (k: keyof typeof f) => (v: string) => { setF((p) => ({ ...p, [k]: v })); setError(''); };
  const save = () => {
    try {
      if (user) {
        updateUser(user.id, { name: f.name, username: f.username, role: f.role, active: f.active });
        toast('User updated.');
      } else {
        if (f.password !== f.confirm) return setError('The two passwords do not match.');
        addUser({ name: f.name, username: f.username, role: f.role, password: f.password });
        toast('User added. Share the username and password with them.');
      }
      onClose();
    } catch (e) { setError(errMsg(e)); }
  };
  return (
    <Modal title={user ? 'Edit User' : 'Add User'} onClose={onClose} size="md"
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save}>{user ? 'Save' : 'Add User'}</button></>}>
      {error && <div className="form-error" role="alert"><Icon name="alert" size={16} />{error}</div>}
      <FormGrid cols={2}>
        <Field label="Name" required><Input value={f.name} onChange={set('name')} placeholder="Full name" autoFocus /></Field>
        <Field label="Username" required hint="Used to sign in. No spaces."><Input value={f.username} onChange={set('username')} /></Field>
        <Field label="Role" required hint={ROLES[f.role].desc}><Select value={f.role} onChange={(v) => set('role')(v || 'accountant')} options={ROLE_OPTIONS} placeholder="Select role" /></Field>
        {user && <Field label="Status" hint={isMe ? 'You cannot turn off your own account.' : 'A turned-off user cannot sign in.'}>
          <Select value={f.active ? 'yes' : 'no'} disabled={isMe} onChange={(v) => setF((p) => ({ ...p, active: v !== 'no' }))} options={[{ value: 'yes', label: 'Active' }, { value: 'no', label: 'Turned off' }]} placeholder="Select" />
        </Field>}
        {!user && <Field label="Password" required hint="At least 6 characters"><Input type="password" value={f.password} onChange={set('password')} /></Field>}
        {!user && <Field label="Confirm password" required><Input type="password" value={f.confirm} onChange={set('confirm')} /></Field>}
      </FormGrid>
      {user && <p className="hint">To change this user's password, use the <Icon name="settings" size={13} /> button in the list.</p>}
    </Modal>
  );
}

function PasswordForm({ user, onClose }: { user: PublicUser; onClose: () => void }) {
  const [pw, setPw] = useState(''); const [confirm, setConfirm] = useState(''); const [error, setError] = useState('');
  const save = () => {
    if (pw !== confirm) return setError('The two passwords do not match.');
    try { setPassword(user.id, pw); toast(`New password set for ${user.name}.`); onClose(); } catch (e) { setError(errMsg(e)); }
  };
  return (
    <Modal title={`Set new password: ${user.name}`} onClose={onClose} size="sm"
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save}>Save Password</button></>}>
      {error && <div className="form-error" role="alert"><Icon name="alert" size={16} />{error}</div>}
      <FormGrid cols={2}>
        <Field label="New password" required hint="At least 6 characters"><Input type="password" value={pw} onChange={(v) => { setPw(v); setError(''); }} autoFocus /></Field>
        <Field label="Confirm password" required><Input type="password" value={confirm} onChange={(v) => { setConfirm(v); setError(''); }} /></Field>
      </FormGrid>
    </Modal>
  );
}

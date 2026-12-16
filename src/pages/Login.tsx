import { FormEvent, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Icon, Logo } from '../components/Icon';
import { errMsg } from '../core/services';
import { ROLES, login, useAuth } from '../core/auth';
import { DEMO_USERS } from '../core/demoUsers';
import { AppError, useSettings } from '../core/store';

/** Sign-in: brand panel on one side; one tab per role and the form on the other. Clicking a role fills in its demo login. */
export default function Login() {
  const { me } = useAuth(); const s = useSettings();
  const nav = useNavigate(); const loc = useLocation();
  const from = (loc.state as { from?: string } | null)?.from || '/';
  const first = DEMO_USERS[0];
  const [tab, setTab] = useState(first.role);
  const [username, setUsername] = useState(first.username);
  const [password, setPassword] = useState(first.password);
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  if (me) return <Navigate to={from} replace />;

  const pick = (role: typeof tab) => {
    const d = DEMO_USERS.find((x) => x.role === role)!;
    setTab(role); setUsername(d.username); setPassword(d.password); setError('');
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    try {
      if (!username.trim() || !password) throw new AppError('Please enter your username and password.');
      login(username, password);
      nav(from, { replace: true });
    } catch (err) { setError(errMsg(err)); }
  };
  const cur = DEMO_USERS.find((d) => d.role === tab)!;

  return (
    <div className="login-page">
      <div className="login-card">
        <section className="login-brand" aria-hidden="true">
          <div className="login-dots" />
          <div className="login-brand-in">
            <div className="login-logo"><Logo size={74} /></div>
            <h1>{s.company.name || 'RAM FOODS'}</h1>
            <p>ERP SUITE</p>
            <span className="login-bar" />
            <small>Onion processing &amp; manufacturing: purchase to sales, in one place</small>
          </div>
        </section>

        <section className="login-form">
          <div className="login-form-in">
            <h2>Sign in</h2>
            <p className="login-sub">Choose your role, then sign in.</p>

            <div className="login-tabs" role="tablist" aria-label="Sign in as">
              {DEMO_USERS.map((d) => (
                <button key={d.role} type="button" role="tab" aria-selected={tab === d.role} className={tab === d.role ? 'on' : ''} onClick={() => pick(d.role)}>{d.tab}</button>
              ))}
            </div>

            <form onSubmit={submit} noValidate>
              <label className="login-label" htmlFor="login-user">Username</label>
              <div className="login-input">
                <Icon name="users" size={16} />
                <input id="login-user" value={username} onChange={(e) => { setUsername(e.target.value); setError(''); }} autoComplete="username" />
              </div>
              <label className="login-label" htmlFor="login-password">Password</label>
              <div className="login-input">
                <Icon name="settings" size={16} />
                <input id="login-password" type={show ? 'text' : 'password'} value={password} onChange={(e) => { setPassword(e.target.value); setError(''); }} autoComplete="current-password" />
                <button type="button" className="login-eye" onClick={() => setShow(!show)} tabIndex={-1} aria-label={show ? 'Hide password' : 'Show password'}><Icon name="eye" size={16} /></button>
              </div>
              {error && <div className="login-error" role="alert"><Icon name="alert" size={16} />{error}</div>}
              <button type="submit" className="login-submit">Sign In</button>
            </form>

            <div className="login-demo">
              <p className="login-demo-t">Demo credentials ({cur.name} · {ROLES[cur.role].label})</p>
              <p>Username: <b>{cur.username}</b></p>
              <p>Password: <b>{cur.password}</b></p>
              <p className="login-demo-can">Can open: {ROLES[cur.role].desc}</p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

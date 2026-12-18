import { useSyncExternalStore } from 'react';
import { AppError, isAuthKey, readAuth, writeAuth } from './store';
import { nowIso, uid } from './format';
import { DEMO_USERS } from './demoUsers';

/**
 * Login accounts and roles.
 * All data lives in this browser, so this is a front-door lock for staff, not server-grade security:
 * anyone with access to the browser's developer tools can still read the stored business data.
 */
export type Role = 'admin' | 'manager' | 'accountant' | 'production';
export interface AppUser { id: string; name: string; username: string; role: Role; active: boolean; salt: string; hash: string; createdAt: string; updatedAt: string }
export type PublicUser = Omit<AppUser, 'salt' | 'hash'>;

export const ROLES: Record<Role, { label: string; desc: string; areas: string[] }> = {
  admin: { label: 'Administrator', desc: 'Everything, including users, company settings and backups.', areas: ['*'] },
  manager: { label: 'Manager', desc: 'All modules and master lists. Not users, company settings or backups.', areas: ['/', '/purchase', '/production', '/inventory', '/brokers', '/sales', '/jobwork', '/accounts', '/accounting', '/reports', '/masters', '/settings'] },
  accountant: { label: 'Accountant', desc: 'Purchases, brokers, sales, accounts and reports.', areas: ['/', '/purchase', '/brokers', '/sales', '/accounts', '/accounting', '/reports'] },
  production: { label: 'Production / Store', desc: 'Processing, inventory and job work.', areas: ['/', '/production', '/inventory', '/jobwork'] },
};
export const ROLE_OPTIONS = (Object.keys(ROLES) as Role[]).map((r) => ({ value: r, label: ROLES[r].label }));

/** Masters & Settings tabs only an administrator may open. */
export const ADMIN_TABS = ['company', 'gst', 'backup', 'users', 'access'];

/** Per-role, per-page access set in Access Control. Pages not listed fall back to the role's standard access. */
export type Level = 'hidden' | 'read' | 'write';
let access: Record<string, Record<string, Level>> = {};
const areaAllows = (role: Role, path: string): boolean => {
  const areas = ROLES[role].areas;
  if (areas.includes('*')) return true;
  if (path === '/' || path === '') return areas.includes('/');
  return areas.some((a) => a !== '/' && (path === a || path.startsWith(a + '/')));
};
/** The standard level for a page (what "Reset to standard" restores). */
export function standardLevel(role: Role, path: string): Level {
  if (role === 'admin') return 'write';
  if (path.startsWith('/settings/') && ADMIN_TABS.includes(path.split('/')[2])) return 'hidden';
  return areaAllows(role, path) ? 'write' : 'hidden';
}
/** The page key an override applies to: the longest saved page path that is a prefix of this path. */
function overrideFor(role: Role, path: string): Level | undefined {
  const m = access[role]; if (!m) return undefined;
  if (m[path]) return m[path];
  let best = '';
  for (const k of Object.keys(m)) if (k !== '/' && path.startsWith(k + '/') && k.length > best.length) best = k;
  return best ? m[best] : undefined;
}
export function levelOf(role: Role | undefined, path: string): Level {
  if (!role) return 'hidden';
  if (role === 'admin') return 'write';
  return overrideFor(role, path) ?? standardLevel(role, path);
}
export const canAccess = (role: Role | undefined, path: string): boolean => levelOf(role, path) !== 'hidden';
export const canSeeTab = (role: Role | undefined, tab: string) => !!role && levelOf(role, '/settings/' + tab) !== 'hidden';
export const getAccess = () => access;

// ---------- password hashing (salted, stretched SHA-256; works on plain http too) ----------
const K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
export function sha256(msg: Uint8Array): Uint8Array {
  const len = msg.length;
  const total = ((len + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(total); buf.set(msg); buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(total - 4, (len * 8) >>> 0); dv.setUint32(total - 8, Math.floor((len * 8) / 2 ** 32));
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const W = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < total; o += 64) {
    for (let i = 0; i < 16; i++) W[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
      const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
  }
  const out = new Uint8Array(32); const odv = new DataView(out.buffer);
  H.forEach((v, i) => odv.setUint32(i * 4, v >>> 0));
  return out;
}
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const ROUNDS = 20000;
function hashPassword(password: string, salt: string): string {
  const pw = new TextEncoder().encode(password);
  let h = sha256(new TextEncoder().encode(salt + ':' + password));
  const buf = new Uint8Array(32 + pw.length); buf.set(pw, 32);
  for (let i = 0; i < ROUNDS; i++) { buf.set(h, 0); h = sha256(buf); }
  return hex(h);
}
function newSalt(): string {
  const b = new Uint8Array(16);
  try { crypto.getRandomValues(b); } catch { for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256); }
  return hex(b);
}
const sameText = (a: string, b: string) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

// ---------- state ----------
const listeners = new Set<() => void>();
let users: AppUser[] = [];
let sessionId: string | null = null;
let snapshot: { users: PublicUser[]; me: PublicUser | null; access: typeof access } = { users: [], me: null, access: {} };
const strip = ({ salt: _s, hash: _h, ...u }: AppUser): PublicUser => u;

function loadAuth() {
  try { const v = JSON.parse(readAuth('users') || '[]'); users = Array.isArray(v) ? v : []; } catch { users = []; }
  sessionId = readAuth('session');
  try { const v = JSON.parse(readAuth('access') || '{}'); access = v && typeof v === 'object' ? v : {}; } catch { access = {}; }
  // one demo account per role, created once per browser (an admin may later change or delete them)
  if (!readAuth('demo_seeded')) {
    const now = nowIso();
    const missing = DEMO_USERS.filter((d) => !users.some((u) => u.username === d.username)).map((d): AppUser => {
      const salt = newSalt();
      return { id: uid(), name: d.name, username: d.username, role: d.role, active: true, salt, hash: hashPassword(d.password, salt), createdAt: now, updatedAt: now };
    });
    if (missing.length) { users = [...users, ...missing]; writeAuth('users', JSON.stringify(users)); }
    writeAuth('demo_seeded', '1');
  }
  refresh();
}
function refresh() {
  const me = users.find((u) => u.id === sessionId && u.active);
  if (sessionId && !me) { sessionId = null; writeAuth('session', null); }
  snapshot = { users: users.map(strip), me: me ? strip(me) : null, access };
  listeners.forEach((l) => l());
}
function saveUsers(next: AppUser[]) {
  if (!writeAuth('users', JSON.stringify(next))) throw new AppError('Could not save the user list. Browser storage may be full.');
  users = next; refresh();
}

const subscribe = (l: () => void) => { listeners.add(l); return () => listeners.delete(l); };
export const getAuth = () => snapshot;
export const useAuth = () => useSyncExternalStore(subscribe, getAuth);

export function setLevels(role: Role, levels: Record<string, Level>) {
  const next = { ...access, [role]: levels };
  if (!writeAuth('access', JSON.stringify(next))) throw new AppError('Could not save access settings. Browser storage may be full.');
  access = next; refresh();
}
export function resetLevels(role: Role) {
  const next = { ...access }; delete next[role];
  if (!writeAuth('access', JSON.stringify(next))) throw new AppError('Could not save access settings.');
  access = next; refresh();
}

// ---------- validation ----------
const cleanUsername = (u: string) => u.trim().toLowerCase();
function checkFields(name: string, username: string, exceptId?: string) {
  if (!name.trim()) throw new AppError('Please enter the person\'s name.');
  const un = cleanUsername(username);
  if (!/^[a-z0-9._-]{3,30}$/.test(un)) throw new AppError('Username must be 3 to 30 characters: letters, numbers, dot, dash or underscore. No spaces.');
  if (users.some((u) => u.username === un && u.id !== exceptId)) throw new AppError(`The username "${un}" is already taken.`);
  return un;
}
function checkPassword(pw: string) {
  if (pw.length < 6) throw new AppError('Password must be at least 6 characters.');
}
const activeAdmins = (list: AppUser[]) => list.filter((u) => u.role === 'admin' && u.active).length;

// ---------- actions ----------
export function login(username: string, password: string): PublicUser {
  const u = users.find((x) => x.username === cleanUsername(username));
  if (!u || !sameText(hashPassword(password, u.salt), u.hash)) throw new AppError('Wrong username or password.');
  if (!u.active) throw new AppError('This account has been turned off. Please ask the administrator.');
  sessionId = u.id; writeAuth('session', u.id); refresh();
  return strip(u);
}
export function logout() { sessionId = null; writeAuth('session', null); refresh(); }

export function addUser(d: { name: string; username: string; role: Role; password: string }): PublicUser {
  const username = checkFields(d.name, d.username);
  checkPassword(d.password);
  if (!ROLES[d.role]) throw new AppError('Please choose a role.');
  const salt = newSalt(); const now = nowIso();
  const u: AppUser = { id: uid(), name: d.name.trim(), username, role: d.role, active: true, salt, hash: hashPassword(d.password, salt), createdAt: now, updatedAt: now };
  saveUsers([...users, u]);
  return strip(u);
}
export function updateUser(id: string, d: { name: string; username: string; role: Role; active: boolean }) {
  const i = users.findIndex((u) => u.id === id);
  if (i < 0) throw new AppError('This user no longer exists.');
  const username = checkFields(d.name, d.username, id);
  const next = users.slice();
  next[i] = { ...users[i], name: d.name.trim(), username, role: d.role, active: d.active, updatedAt: nowIso() };
  if (!activeAdmins(next)) throw new AppError('At least one active Administrator is needed, so this change was not saved.');
  saveUsers(next);
}
export function setPassword(id: string, password: string) {
  checkPassword(password);
  const salt = newSalt();
  saveUsers(users.map((u) => (u.id === id ? { ...u, salt, hash: hashPassword(password, salt), updatedAt: nowIso() } : u)));
}
export function deleteUser(id: string) {
  if (id === sessionId) throw new AppError('You cannot delete the account you are signed in with.');
  const next = users.filter((u) => u.id !== id);
  if (!activeAdmins(next)) throw new AppError('At least one active Administrator is needed, so this user was not deleted.');
  saveUsers(next);
}

if (typeof window !== 'undefined') {
  loadAuth();
  // sign-in / sign-out in another tab applies here too
  window.addEventListener('storage', (e) => { if (isAuthKey(e.key)) loadAuth(); });
}

// ---------------------------------------------------------------------------
// DEMO accounts, one per role. They are created once in each browser and shown on the login page,
// where clicking a role tab fills in its username and password.
// These passwords are visible to anyone who opens the login page: for real use, change them in
// Masters & Settings → Users (or delete this list and the credentials card on the login page).
// ---------------------------------------------------------------------------
import type { Role } from './auth';

export interface DemoUser { role: Role; username: string; password: string; name: string; tab: string }

export const DEMO_USERS: DemoUser[] = [
  { role: 'admin', username: 'admin', password: 'Admin@123', name: 'Admin User', tab: 'Admin' },
  { role: 'manager', username: 'manager', password: 'Manager@123', name: 'Plant Manager', tab: 'Manager' },
  { role: 'accountant', username: 'accountant', password: 'Accounts@123', name: 'Accounts Team', tab: 'Accounts' },
  { role: 'production', username: 'production', password: 'Store@123', name: 'Production Supervisor', tab: 'Production' },
];

# RAM FOODS – Manufacturing ERP

Run: `npm install` then `npm run dev` (http://localhost:5173). Production build: `npm run build`.
All data is stored in browser LocalStorage only (see `src/core/store.ts`, the only file touching storage).
Architecture: `src/core` (types, store, services = business rules, inventory, ledger, calc, docs), `src/components` (UI kit), `src/pages` (modules).

Sign-in: the login page has one tab per role (Admin, Manager, Accounts, Production). Clicking a tab fills in that role's demo
username and password (`src/core/demoUsers.ts`); each role only sees its own modules (`src/core/auth.ts`). The profile menu
(top right) has Switch Role and Log Out. The Administrator manages accounts in Masters & Settings → Users.
Accounts are stored in the same browser (password hashes only) and are not part of data backups. This is a local lock for staff,
not server security, and the demo passwords are shown on the login page: change them before real use.

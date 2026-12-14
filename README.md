# RAM FOODS – Manufacturing ERP

Run: `npm install` then `npm run dev` (http://localhost:5173). Production build: `npm run build`.
All data is stored in browser LocalStorage only (see `src/core/store.ts`, the only file touching storage).
Architecture: `src/core` (types, store, services = business rules, inventory, ledger, calc, docs), `src/components` (UI kit), `src/pages` (modules).

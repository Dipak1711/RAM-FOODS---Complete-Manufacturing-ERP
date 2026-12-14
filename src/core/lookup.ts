import type { DB } from './types';
export const nm = (arr: { id: string; name: string }[], id?: string, fallback = '—') => (id && arr.find((x) => x.id === id)?.name) || fallback;
export const kindOf = (db: DB, productId?: string) => db.categories.find((c) => c.id === db.products.find((p) => p.id === productId)?.categoryId)?.kind;
export const catName = (db: DB, productId?: string) => nm(db.categories, db.products.find((p) => p.id === productId)?.categoryId);
export const wasteProductIds = (db: DB) => new Set(db.products.filter((p) => db.categories.find((c) => c.id === p.categoryId)?.kind === 'waste').map((p) => p.id));
export const FINISHED_KINDS = ['main', 'flex', 'other'];

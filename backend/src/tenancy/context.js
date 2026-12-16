import { AsyncLocalStorage } from 'node:async_hooks';

// Which company (tenant) the current request works for. Every tenant-owned model reads it,
// so queries only ever see that company's rows and new rows are stamped with its id.
const storage = new AsyncLocalStorage();

// Mongoose queries only run when awaited, so `fn`'s result is awaited inside the context:
// runWithTenant(id, () => Branch.find()) then filters even though the caller awaits later.
const runIn = (store, fn) => storage.run(store, async () => await fn());

/** Run `fn` with every tenant-owned query limited to `tenantId`. */
export const runWithTenant = (tenantId, fn) => runIn({ tenantId: tenantId ? String(tenantId) : null }, fn);

/** Run `fn` across all companies (superadmin portal, start-up jobs). */
export const runUnscoped = (fn) => runIn({ tenantId: null, unscoped: true }, fn);

export const currentTenantId = () => storage.getStore()?.tenantId || null;

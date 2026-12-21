import type { AppRoute } from '../types/sagb';

export interface RouteQuotaBudget {
  maxReads: number;
  maxWrites: number;
  maxActiveListeners: number;
}

export interface QuotaCounters {
  reads: number;
  writes: number;
  deletes: number;
  cacheHits: number;
  skippedNoOpWrites: number;
  dedupedRequests: number;
  activeListeners: Record<string, { route: string; label: string; startedAt: number }>;
  byRoute: Record<string, { reads: number; writes: number; deletes: number; cacheHits: number; skippedNoOpWrites: number }>;
}

/**
 * Per-route Firestore quota budgets enforced in dev/staging builds.
 * Exceeding any budget emits a structured console warning so drain regressions
 * are caught before production deploys.
 */
export const ROUTE_QUOTA_BUDGETS: Record<string, RouteQuotaBudget> = {
  dashboard: { maxReads: 120, maxWrites: 10, maxActiveListeners: 3 },
  chat: { maxReads: 120, maxWrites: 40, maxActiveListeners: 4 },
  'admin-requests': { maxReads: 100, maxWrites: 25, maxActiveListeners: 3 },
  'admin-roles': { maxReads: 120, maxWrites: 30, maxActiveListeners: 3 },
  'admin-points': { maxReads: 100, maxWrites: 20, maxActiveListeners: 3 },
  profile: { maxReads: 60, maxWrites: 10, maxActiveListeners: 2 },
  'dept-management': { maxReads: 80, maxWrites: 15, maxActiveListeners: 2 },
  'dept-planning': { maxReads: 100, maxWrites: 20, maxActiveListeners: 2 },
  'dept-ideas': { maxReads: 100, maxWrites: 20, maxActiveListeners: 2 },
};

const IS_DEV =
  typeof import.meta !== 'undefined' &&
  typeof import.meta.env === 'object' &&
  Boolean(import.meta.env?.DEV);

const state: QuotaCounters = {
  reads: 0,
  writes: 0,
  deletes: 0,
  cacheHits: 0,
  skippedNoOpWrites: 0,
  dedupedRequests: 0,
  activeListeners: {},
  byRoute: {},
};

let currentRoute: string = 'dashboard';
let listenerSeq = 0;

function ensureRouteBucket(route: string) {
  if (!state.byRoute[route]) {
    state.byRoute[route] = {
      reads: 0,
      writes: 0,
      deletes: 0,
      cacheHits: 0,
      skippedNoOpWrites: 0,
    };
  }
  return state.byRoute[route];
}

function checkBudget(route: string) {
  if (!IS_DEV) return;
  const budget = ROUTE_QUOTA_BUDGETS[route];
  if (!budget) return;
  const bucket = ensureRouteBucket(route);
  const routeListeners = Object.values(state.activeListeners).filter((l) => l.route === route).length;

  if (bucket.reads > budget.maxReads) {
    console.warn(`[SAGB Quota] Route "${route}" exceeded read budget (${bucket.reads}/${budget.maxReads})`);
  }
  if (bucket.writes > budget.maxWrites) {
    console.warn(`[SAGB Quota] Route "${route}" exceeded write budget (${bucket.writes}/${budget.maxWrites})`);
  }
  if (routeListeners > budget.maxActiveListeners) {
    console.warn(
      `[SAGB Quota] Route "${route}" exceeded listener budget (${routeListeners}/${budget.maxActiveListeners})`
    );
  }
}

export function setQuotaRoute(route: AppRoute | string): void {
  currentRoute = route;
  ensureRouteBucket(route);
}

export function trackRead(count = 1, label?: string): void {
  const safeCount = Math.max(0, count);
  state.reads += safeCount;
  ensureRouteBucket(currentRoute).reads += safeCount;
  if (IS_DEV && safeCount >= 50) {
    console.info(`[SAGB Quota] Large read (+${safeCount}) on "${currentRoute}"${label ? ` · ${label}` : ''}`);
  }
  checkBudget(currentRoute);
}

export function trackWrite(count = 1): void {
  const safeCount = Math.max(0, count);
  state.writes += safeCount;
  ensureRouteBucket(currentRoute).writes += safeCount;
  checkBudget(currentRoute);
}

export function trackDelete(count = 1): void {
  const safeCount = Math.max(0, count);
  state.deletes += safeCount;
  ensureRouteBucket(currentRoute).deletes += safeCount;
}

export function trackCacheHit(count = 1): void {
  const safeCount = Math.max(0, count);
  state.cacheHits += safeCount;
  ensureRouteBucket(currentRoute).cacheHits += safeCount;
}

export function trackSkippedNoOp(): void {
  state.skippedNoOpWrites += 1;
  ensureRouteBucket(currentRoute).skippedNoOpWrites += 1;
}

export function trackDeduped(): void {
  state.dedupedRequests += 1;
}

export function registerListener(label: string, route?: string): () => void {
  const id = `lst_${++listenerSeq}`;
  const targetRoute = route || currentRoute;
  state.activeListeners[id] = { route: targetRoute, label, startedAt: Date.now() };
  checkBudget(targetRoute);
  let closed = false;
  return () => {
    if (closed) return;
    closed = true;
    delete state.activeListeners[id];
  };
}

export function getQuotaSnapshot(): QuotaCounters & { activeListenerCount: number; currentRoute: string } {
  return {
    ...state,
    activeListeners: { ...state.activeListeners },
    byRoute: Object.fromEntries(Object.entries(state.byRoute).map(([k, v]) => [k, { ...v }])),
    activeListenerCount: Object.keys(state.activeListeners).length,
    currentRoute,
  };
}

export function assertRouteBudgets(): Array<{ route: string; metric: string; value: number; limit: number }> {
  const violations: Array<{ route: string; metric: string; value: number; limit: number }> = [];
  for (const [route, budget] of Object.entries(ROUTE_QUOTA_BUDGETS)) {
    const bucket = state.byRoute[route];
    if (bucket) {
      if (bucket.reads > budget.maxReads) {
        violations.push({ route, metric: 'reads', value: bucket.reads, limit: budget.maxReads });
      }
      if (bucket.writes > budget.maxWrites) {
        violations.push({ route, metric: 'writes', value: bucket.writes, limit: budget.maxWrites });
      }
    }
    const routeListeners = Object.values(state.activeListeners).filter((l) => l.route === route).length;
    if (routeListeners > budget.maxActiveListeners) {
      violations.push({
        route,
        metric: 'activeListeners',
        value: routeListeners,
        limit: budget.maxActiveListeners,
      });
    }
  }
  return violations;
}

export function resetQuotaCounters(): void {
  state.reads = 0;
  state.writes = 0;
  state.deletes = 0;
  state.cacheHits = 0;
  state.skippedNoOpWrites = 0;
  state.dedupedRequests = 0;
  state.byRoute = {};
}

declare global {
  interface Window {
    __SAGB_QUOTA__?: {
      snapshot: typeof getQuotaSnapshot;
      violations: typeof assertRouteBudgets;
      reset: typeof resetQuotaCounters;
      budgets: typeof ROUTE_QUOTA_BUDGETS;
    };
  }
}

if (typeof window !== 'undefined' && IS_DEV) {
  window.__SAGB_QUOTA__ = {
    snapshot: getQuotaSnapshot,
    violations: assertRouteBudgets,
    reset: resetQuotaCounters,
    budgets: ROUTE_QUOTA_BUDGETS,
  };
}

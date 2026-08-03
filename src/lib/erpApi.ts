/**
 * Avante / IOSPL ERP client and aggregations.
 *
 * This runs inside Next.js route handlers so the dashboard needs no separate
 * backend host: the same deployment serves the pages and the data. It is a port
 * of the Flask app that used to live at app.py / api_client.py.
 *
 * Everything here is server-only. The ERP credentials must never reach the
 * browser bundle, so nothing in this file may be imported from a client
 * component.
 */

import 'server-only';

import { buildStateFilter, normalizeState } from './states';

const BASE_URL =
  process.env.AVANTE_API_URL || 'https://order.avantemedicals.com/API/api.php';

const CREDENTIALS = {
  username: process.env.AVANTE_API_USERNAME || 'u2vp8kb',
  password: process.env.AVANTE_API_PASSWORD || 'asdftuy#$%78@!',
};

// Report responses are cached for this long. The year-over-year and
// non-billing-dealer views fan out into many single-year/single-month calls
// that overlap heavily across widgets, so without this the same window gets
// refetched on every dashboard render.
const REPORT_CACHE_TTL_MS =
  Number(process.env.AVANTE_CACHE_TTL || '300') * 1000;

// How many months back to look when hunting for a dealer's last invoice
const LAST_BILLING_LOOKBACK_MONTHS = 18;

export type Mode = 'avante' | 'iospl';

export interface SalesRow {
  cust_id?: string;
  id?: string;
  comp_nm?: string;
  city?: string;
  state?: string;
  parent_category?: string;
  category_name?: string;
  meta_keyword?: string;
  SQ?: string;
  SV?: string;
  [key: string]: unknown;
}

const ACTION_BY_MODE: Record<Mode, string> = {
  avante: 'get_sales_report',
  iospl: 'get_iospl_sales_report',
};

/**
 * Cached bearer token. The JWT lives ~15 minutes, so rather than tracking
 * expiry we retry once on 401 and re-login.
 *
 * Serverless instances are recycled freely, so both this and the report cache
 * are best-effort per-instance rather than shared.
 */
let cachedToken: string | null = null;

const reportCache = new Map<string, { fetchedAt: number; rows: SalesRow[] }>();

async function login(force = false): Promise<string> {
  if (cachedToken && !force) return cachedToken;

  const response = await fetch(`${BASE_URL}?action=login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(CREDENTIALS),
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`Login failed: HTTP ${response.status}`);
  }

  const data = await response.json();
  if (data?.status !== 'success' || !data?.token) {
    throw new Error(`Login rejected: ${data?.status ?? 'unknown'}`);
  }

  cachedToken = data.token as string;
  return cachedToken;
}

/**
 * Fetch a sales report for one mode and date window, with bearer auth and a
 * single re-login retry on 401. Dates are DD-MM-YYYY.
 */
export async function fetchSales(
  mode: Mode,
  startDate: string,
  endDate: string,
): Promise<SalesRow[]> {
  const action = ACTION_BY_MODE[mode];
  const cacheKey = `${action}|${startDate}|${endDate}`;

  const cached = reportCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < REPORT_CACHE_TTL_MS) {
    return cached.rows;
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    const token = await login(attempt > 0);

    const response = await fetch(`${BASE_URL}?action=${action}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ startdate: startDate, enddate: endDate }),
      cache: 'no-store',
    });

    // Token expired mid-flight: drop it and retry once
    if (response.status === 401 && attempt === 0) {
      cachedToken = null;
      continue;
    }

    if (!response.ok) {
      throw new Error(`Report ${action} failed: HTTP ${response.status}`);
    }

    const data = await response.json();
    const rows: SalesRow[] = Array.isArray(data?.report_data) ? data.report_data : [];

    reportCache.set(cacheKey, { fetchedAt: Date.now(), rows });
    return rows;
  }

  throw new Error('Authentication retry exhausted');
}

/**
 * Drop rows outside a user's permitted states.
 *
 * The ERP has no per-user scoping -- every call uses one service account and
 * comes back with the whole country -- so this is where a restricted user's
 * view is actually cut down. It has to run on the server: filtering in the
 * browser leaves /api/<mode>/sales returning everything to anyone who asks.
 *
 * An empty or missing allow-list means unrestricted.
 */
export function filterRowsByState<T extends { state?: unknown }>(
  rows: T[],
  allowedStates: string[] | undefined | null,
): T[] {
  const allowed = buildStateFilter(allowedStates);
  if (!allowed) return rows;

  return rows.filter((row) => allowed.has(normalizeState(row.state)));
}

const num = (value: unknown): number => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

const text = (value: unknown, fallback = 'Unknown'): string => {
  const trimmed = String(value ?? '').trim();
  return trimmed || fallback;
};

export function parseSalesData(rows: SalesRow[]) {
  let totalRevenue = 0;
  let totalQuantity = 0;
  const dealers = new Set<string>();
  const products = new Set<string>();

  for (const row of rows) {
    totalRevenue += num(row.SV);
    totalQuantity += num(row.SQ);
    if (row.comp_nm) dealers.add(String(row.comp_nm).trim());
    if (row.category_name) products.add(String(row.category_name).trim());
  }

  return {
    total_revenue: Math.round(totalRevenue * 100) / 100,
    total_quantity: Math.trunc(totalQuantity),
    total_dealers: dealers.size,
    total_products: products.size,
    data: rows,
  };
}

/** Group rows by a key, summing sales and quantity, highest sales first. */
function aggregate<T extends Record<string, unknown>>(
  rows: SalesRow[],
  keyOf: (row: SalesRow) => string,
  seed: (row: SalesRow) => T,
): Array<T & { total_sales: number; total_quantity: number; transaction_count: number }> {
  const buckets = new Map<string, any>();

  for (const row of rows) {
    const key = keyOf(row);
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { ...seed(row), total_sales: 0, total_quantity: 0, transaction_count: 0 };
      buckets.set(key, bucket);
    }
    bucket.total_sales += num(row.SV);
    bucket.total_quantity += num(row.SQ);
    bucket.transaction_count += 1;
  }

  return [...buckets.values()].sort((a, b) => b.total_sales - a.total_sales);
}

export const getDealerPerformance = (rows: SalesRow[]) =>
  aggregate(rows, (row) => text(row.comp_nm), (row) => ({
    dealer_name: text(row.comp_nm),
  }));

export const getStatePerformance = (rows: SalesRow[]) =>
  aggregate(rows, (row) => text(row.state), (row) => ({
    state: text(row.state),
  }));

export const getCityPerformance = (rows: SalesRow[]) =>
  aggregate(rows, (row) => text(row.city), (row) => ({
    city: text(row.city),
    state: text(row.state, ''),
  }));

export const getCategoryPerformance = (rows: SalesRow[]) =>
  aggregate(
    rows,
    (row) => `${text(row.category_name)}__${text(row.comp_nm)}`,
    (row) => ({
      product_name: text(row.category_name),
      dealer_name: text(row.comp_nm),
      parent_category: text(row.parent_category, ''),
    }),
  );

/* ------------------------------------------------------------------ dates */

const pad = (value: number) => String(value).padStart(2, '0');

export const toApiDate = (date: Date) =>
  `${pad(date.getDate())}-${pad(date.getMonth() + 1)}-${date.getFullYear()}`;

/** Parse DD-MM-YYYY. Returns null when malformed. */
export function parseApiDate(value: string): Date | null {
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(value ?? '');
  if (!match) return null;

  const [, day, month, year] = match;
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  return Number.isNaN(date.getTime()) ? null : date;
}

/* ------------------------------------------------- comparative analysis */

/**
 * Sales rows tagged with the year they came from.
 *
 * Upstream rows carry no date, so a single call over a multi-year range comes
 * back with no way to tell the years apart. Query each calendar year
 * separately, clipped to the requested range, and stamp a year on every row.
 */
export async function getComparativeAnalysis(
  mode: Mode,
  start: Date,
  end: Date,
  allowedStates?: string[] | null,
): Promise<{ rows: Array<SalesRow & { year: string }>; years: string[] }> {
  const rows: Array<SalesRow & { year: string }> = [];
  const years: string[] = [];

  for (let year = start.getFullYear(); year <= end.getFullYear(); year++) {
    const windowStart = new Date(Math.max(start.getTime(), new Date(year, 0, 1).getTime()));
    const windowEnd = new Date(Math.min(end.getTime(), new Date(year, 11, 31).getTime()));

    const yearRows = filterRowsByState(
      await fetchSales(mode, toApiDate(windowStart), toApiDate(windowEnd)),
      allowedStates,
    );

    years.push(String(year));
    for (const row of yearRows) {
      rows.push({ ...row, year: String(year) });
    }
  }

  return { rows, years };
}

/* ------------------------------------------------- non-billing dealers */

/** First and last day of the month `monthsBack` months before `anchor`. */
function monthBounds(anchor: Date, monthsBack: number): [Date, Date] {
  const first = new Date(anchor.getFullYear(), anchor.getMonth() - monthsBack, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
  return [first, last];
}

/**
 * Find each dealer's most recent billing month.
 *
 * Upstream rows carry no transaction date, so the only way to place a sale in
 * time is to ask for a narrow window. Walk backwards a month at a time and stop
 * early once every dealer is accounted for. Resolution is a month, not a day --
 * the date returned is the last day of the month the dealer last billed.
 */
async function lastBillingMonths(
  mode: Mode,
  anchor: Date,
  dealerNames: Iterable<string>,
): Promise<Map<string, Date>> {
  const pending = new Set(dealerNames);
  const found = new Map<string, Date>();

  for (let monthsBack = 0; monthsBack < LAST_BILLING_LOOKBACK_MONTHS; monthsBack++) {
    if (pending.size === 0) break;

    const [monthStart, monthEnd] = monthBounds(anchor, monthsBack);
    if (monthStart > anchor) continue;

    const cappedEnd = new Date(Math.min(monthEnd.getTime(), anchor.getTime()));

    let rows: SalesRow[];
    try {
      rows = await fetchSales(mode, toApiDate(monthStart), toApiDate(cappedEnd));
    } catch {
      // A single bad month shouldn't sink the whole table
      continue;
    }

    for (const row of rows) {
      const name = row.comp_nm ? String(row.comp_nm) : '';
      if (!pending.has(name)) continue;
      if (num(row.SV) <= 0) continue;

      found.set(name, cappedEnd);
      pending.delete(name);
    }
  }

  return found;
}

export interface NonBillingDealer {
  dealer_name: string;
  city: string;
  state: string;
  previous_period_sales: number;
  current_period_sales: number;
  decline_percentage: number;
  last_billing_date?: string;
  days_since_last_billing?: number;
}

/**
 * Dealers who billed in the preceding period but not in the current one.
 *
 * Compares the requested window against the equally long window immediately
 * before it. Dealers whose sales dropped come back worst-decline first.
 */
export async function getNonBillingDealers(
  mode: Mode,
  start: Date,
  end: Date,
  allowedStates?: string[] | null,
): Promise<NonBillingDealer[]> {
  const dayMs = 24 * 60 * 60 * 1000;
  const previousEnd = new Date(start.getTime() - dayMs);
  const previousStart = new Date(previousEnd.getTime() - (end.getTime() - start.getTime()));

  const [allCurrentRows, allPreviousRows] = await Promise.all([
    fetchSales(mode, toApiDate(start), toApiDate(end)),
    fetchSales(mode, toApiDate(previousStart), toApiDate(previousEnd)),
  ]);

  // Restricting both windows keeps out-of-scope dealers out of `declining`,
  // which is also what stops the last-billing lookup below from reporting on
  // them -- it only ever asks about dealers already in that set.
  const currentRows = filterRowsByState(allCurrentRows, allowedStates);
  const previousRows = filterRowsByState(allPreviousRows, allowedStates);

  const totalsByDealer = (rows: SalesRow[]) => {
    const totals = new Map<string, { sales: number; city: string; state: string }>();
    for (const row of rows) {
      const name = row.comp_nm ? String(row.comp_nm) : '';
      if (!name) continue;

      let entry = totals.get(name);
      if (!entry) {
        entry = { sales: 0, city: text(row.city, ''), state: text(row.state, '') };
        totals.set(name, entry);
      }
      entry.sales += num(row.SV);
    }
    return totals;
  };

  const current = totalsByDealer(currentRows);
  const previous = totalsByDealer(previousRows);

  const declining = new Map<string, NonBillingDealer>();
  for (const [name, prev] of previous) {
    if (prev.sales <= 0) continue;

    const currentSales = current.get(name)?.sales ?? 0;
    if (currentSales >= prev.sales) continue;

    declining.set(name, {
      dealer_name: name,
      city: prev.city,
      state: prev.state,
      previous_period_sales: Math.round(prev.sales * 100) / 100,
      current_period_sales: Math.round(currentSales * 100) / 100,
      decline_percentage:
        Math.round(((prev.sales - currentSales) / prev.sales) * 100 * 100) / 100,
    });
  }

  const lastBilled = await lastBillingMonths(mode, end, declining.keys());
  for (const [name, entry] of declining) {
    const billedOn = lastBilled.get(name);
    if (!billedOn) continue;

    entry.last_billing_date = toApiDate(billedOn);
    entry.days_since_last_billing = Math.max(
      Math.round((end.getTime() - billedOn.getTime()) / dayMs),
      0,
    );
  }

  return [...declining.values()].sort(
    (a, b) => b.decline_percentage - a.decline_percentage,
  );
}

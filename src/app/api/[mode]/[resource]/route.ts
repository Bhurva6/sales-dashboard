/**
 * Dashboard data API.
 *
 * Serves /api/avante/<resource> and /api/iospl/<resource> from the same
 * deployment as the pages, so the dashboard needs no separate backend host and
 * no NEXT_PUBLIC_API_URL. Replaces the Flask app that used to run alongside it.
 *
 * The static segments under /api (auth, admin, send-email) take precedence over
 * this dynamic [mode] segment, so those routes are unaffected.
 *
 * Every response is cut down to the states on the caller's session before it
 * leaves the server. The dashboard also filters client-side for its own
 * bookkeeping, but that is presentation only -- these URLs are reachable
 * directly, so this is the enforcement point.
 */

import { NextRequest, NextResponse } from 'next/server';
import {
  Mode,
  fetchSales,
  filterRowsByState,
  parseSalesData,
  getDealerPerformance,
  getStatePerformance,
  getCityPerformance,
  getCategoryPerformance,
  getComparativeAnalysis,
  getNonBillingDealers,
  parseApiDate,
} from '@/lib/erpApi';
import { SESSION_COOKIE, verifySessionToken } from '@/lib/session';
import { buildStateFilter, isUnrestricted } from '@/lib/states';

// Upstream is live data and each request can fan out into several ERP calls
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MODES: Mode[] = ['avante', 'iospl'];

const DEFAULT_START = '01-01-2025';
const DEFAULT_END = '31-12-2025';

/** Resources whose success shape is a bare array, not an object. */
const LIST_RESOURCES = [
  'dealer-performance',
  'state-performance',
  'category-performance',
  'city-performance',
  'non-billing-dealers',
];

/**
 * An error or empty result in the shape the caller expects.
 *
 * The list resources are read straight into an array by the widgets, so handing
 * them an error object turns a 401 into a TypeError further down the page.
 */
function emptyResponse(resource: string, status: number, message?: string) {
  if (LIST_RESOURCES.includes(resource)) {
    return NextResponse.json([], { status });
  }

  return NextResponse.json(
    {
      status: status === 200 ? 'success' : 'error',
      ...(message ? { message } : {}),
      data: [],
      report_data: [],
      count: 0,
      total_revenue: 0,
      total_quantity: 0,
      total_dealers: 0,
      total_products: 0,
    },
    { status },
  );
}

export async function GET(
  request: NextRequest,
  { params }: { params: { mode: string; resource: string } },
) {
  const { mode, resource } = params;

  if (!MODES.includes(mode as Mode)) {
    return NextResponse.json({ status: 'error', message: 'Unknown mode' }, { status: 404 });
  }

  // The middleware has already rejected unauthenticated callers; this reads the
  // same cookie again for the state grant it carries.
  const session = await verifySessionToken(
    request.cookies.get(SESSION_COOKIE)?.value,
  );

  if (!session) {
    return emptyResponse(resource, 401, 'Authentication required');
  }

  const allowedStates = session.allowedStates;

  // An empty grant means unrestricted, and only an admin is entitled to that.
  // On anyone else it means the grant is missing -- a row written before states
  // existed, or one whose values all normalized away -- so serve nothing rather
  // than everything.
  if (!isUnrestricted(session.role, allowedStates) && buildStateFilter(allowedStates) === null) {
    console.warn(`Refusing ${resource}: session for "${session.username}" carries no states`);
    return emptyResponse(resource, 200);
  }

  const searchParams = request.nextUrl.searchParams;
  const startDate = searchParams.get('start_date') || DEFAULT_START;
  const endDate = searchParams.get('end_date') || DEFAULT_END;

  /** Every raw-row path goes through here, so nothing can skip the filter. */
  const salesRows = async () =>
    filterRowsByState(
      await fetchSales(mode as Mode, startDate, endDate),
      allowedStates,
    );

  try {
    switch (resource) {
      case 'sales': {
        const rows = await salesRows();
        return NextResponse.json({ status: 'success', data: rows, count: rows.length });
      }

      case 'stats':
        return NextResponse.json(parseSalesData(await salesRows()));

      case 'dealer-performance':
        return NextResponse.json(getDealerPerformance(await salesRows()));

      case 'state-performance':
        return NextResponse.json(getStatePerformance(await salesRows()));

      case 'category-performance':
        return NextResponse.json(getCategoryPerformance(await salesRows()));

      case 'city-performance':
        return NextResponse.json(getCityPerformance(await salesRows()));

      case 'comparative-analysis': {
        const range = parseRange(startDate, endDate);
        if (!range) {
          return NextResponse.json(
            { status: 'error', message: 'Dates must be DD-MM-YYYY', report_data: [] },
            { status: 400 },
          );
        }

        const { rows, years } = await getComparativeAnalysis(
          mode as Mode,
          range.start,
          range.end,
          allowedStates,
        );
        return NextResponse.json({
          status: 'success',
          report_data: rows,
          years,
          count: rows.length,
        });
      }

      case 'non-billing-dealers': {
        const range = parseRange(startDate, endDate);
        if (!range) return NextResponse.json([], { status: 400 });

        return NextResponse.json(
          await getNonBillingDealers(mode as Mode, range.start, range.end, allowedStates),
        );
      }

      default:
        return NextResponse.json(
          { status: 'error', message: `Unknown resource: ${resource}` },
          { status: 404 },
        );
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`❌ /api/${mode}/${resource}:`, message);

    return emptyResponse(resource, 500, message);
  }
}

/** Both dates must be DD-MM-YYYY; swaps them if they arrive reversed. */
function parseRange(startDate: string, endDate: string) {
  const start = parseApiDate(startDate);
  const end = parseApiDate(endDate);
  if (!start || !end) return null;

  return end < start ? { start: end, end: start } : { start, end };
}

/**
 * Dashboard data API.
 *
 * Serves /api/avante/<resource> and /api/iospl/<resource> from the same
 * deployment as the pages, so the dashboard needs no separate backend host and
 * no NEXT_PUBLIC_API_URL. Replaces the Flask app that used to run alongside it.
 *
 * The static segments under /api (auth, admin, send-email) take precedence over
 * this dynamic [mode] segment, so those routes are unaffected.
 */

import { NextRequest, NextResponse } from 'next/server';
import {
  Mode,
  fetchSales,
  parseSalesData,
  getDealerPerformance,
  getStatePerformance,
  getCityPerformance,
  getCategoryPerformance,
  getComparativeAnalysis,
  getNonBillingDealers,
  parseApiDate,
} from '@/lib/erpApi';

// Upstream is live data and each request can fan out into several ERP calls
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MODES: Mode[] = ['avante', 'iospl'];

const DEFAULT_START = '01-01-2025';
const DEFAULT_END = '31-12-2025';

export async function GET(
  request: NextRequest,
  { params }: { params: { mode: string; resource: string } },
) {
  const { mode, resource } = params;

  if (!MODES.includes(mode as Mode)) {
    return NextResponse.json({ status: 'error', message: 'Unknown mode' }, { status: 404 });
  }

  const searchParams = request.nextUrl.searchParams;
  const startDate = searchParams.get('start_date') || DEFAULT_START;
  const endDate = searchParams.get('end_date') || DEFAULT_END;

  try {
    switch (resource) {
      case 'sales': {
        const rows = await fetchSales(mode as Mode, startDate, endDate);
        return NextResponse.json({ status: 'success', data: rows, count: rows.length });
      }

      case 'stats': {
        const rows = await fetchSales(mode as Mode, startDate, endDate);
        return NextResponse.json(parseSalesData(rows));
      }

      case 'dealer-performance': {
        const rows = await fetchSales(mode as Mode, startDate, endDate);
        return NextResponse.json(getDealerPerformance(rows));
      }

      case 'state-performance': {
        const rows = await fetchSales(mode as Mode, startDate, endDate);
        return NextResponse.json(getStatePerformance(rows));
      }

      case 'category-performance': {
        const rows = await fetchSales(mode as Mode, startDate, endDate);
        return NextResponse.json(getCategoryPerformance(rows));
      }

      case 'city-performance': {
        const rows = await fetchSales(mode as Mode, startDate, endDate);
        return NextResponse.json(getCityPerformance(rows));
      }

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
          await getNonBillingDealers(mode as Mode, range.start, range.end),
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

    // Match the shapes the widgets expect on failure: the list endpoints read
    // response.json() straight into an array
    const listResources = [
      'dealer-performance',
      'state-performance',
      'category-performance',
      'city-performance',
      'non-billing-dealers',
    ];
    if (listResources.includes(resource)) {
      return NextResponse.json([], { status: 500 });
    }

    return NextResponse.json(
      { status: 'error', message, data: [], report_data: [] },
      { status: 500 },
    );
  }
}

/** Both dates must be DD-MM-YYYY; swaps them if they arrive reversed. */
function parseRange(startDate: string, endDate: string) {
  const start = parseApiDate(startDate);
  const end = parseApiDate(endDate);
  if (!start || !end) return null;

  return end < start ? { start: end, end: start } : { start, end };
}

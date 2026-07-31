'use client';

import React, { useState, useEffect } from 'react';
import { useDashboardStore } from '@/lib/store';
import Layout from '@/components/Layout';
import DataTable from '@/components/DataTable';
import { formatIndianNumber } from '@/lib/utils';

// Same-origin: the API is served by this app. See the note in src/app/page.tsx
const API_BASE = '';

// The API takes DD-MM-YYYY; the store holds YYYY-MM-DD
const formatDateForAPI = (dateStr: string): string => {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return '';
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}-${month}-${date.getFullYear()}`;
};

export default function TablesPage() {
  const { dashboardMode, startDate, endDate, hideInnovative, hideAvante } = useDashboardStore();
  const [loading, setLoading] = useState(false);
  const [salesData, setSalesData] = useState<any[]>([]);

  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      try {
        const formattedStartDate = formatDateForAPI(startDate);
        const formattedEndDate = formatDateForAPI(endDate);

        if (!formattedStartDate || !formattedEndDate) {
          setSalesData([]);
          return;
        }

        const apiEndpoint = dashboardMode === 'avante' ? 'avante' : 'iospl';
        const response = await fetch(
          `${API_BASE}/api/${apiEndpoint}/sales?start_date=${formattedStartDate}&end_date=${formattedEndDate}`
        );
        if (!response.ok) {
          throw new Error(`API error: ${response.status}`);
        }

        const payload = await response.json();
        const rows: any[] = payload.data || payload.report_data || [];

        const mapped = rows
          .filter((row) => {
            const dealer = row.comp_nm || '';
            if (dashboardMode === 'avante' && hideInnovative) {
              return !dealer.toLowerCase().includes('innovative');
            }
            if (dashboardMode === 'iospl' && hideAvante) {
              return !dealer.toLowerCase().includes('avante');
            }
            return true;
          })
          .map((row) => ({
            dealer: row.comp_nm || 'Unknown',
            state: row.state || '-',
            city: (row.city || '-').trim(),
            product: row.category_name || '-',
            category: row.parent_category || '-',
            productCode: row.meta_keyword || '-',
            quantity: formatIndianNumber(Number(row.SQ) || 0),
            value: `₹${(Number(row.SV) || 0).toLocaleString('en-IN', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}`,
          }));

        setSalesData(mapped);
      } catch (error) {
        console.error('Error loading data:', error);
        setSalesData([]);
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, [startDate, endDate, dashboardMode, hideInnovative, hideAvante]);

  // The upstream rows carry no transaction date, so there is no Date column
  const columns = [
    { key: 'dealer', label: 'Dealer Name' },
    { key: 'state', label: 'State' },
    { key: 'city', label: 'City' },
    { key: 'category', label: 'Category' },
    { key: 'product', label: 'Product' },
    { key: 'productCode', label: 'Product Code' },
    { key: 'quantity', label: 'Quantity' },
    { key: 'value', label: 'Value (₹)' },
  ];

  return (
    <Layout>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Sales Data Tables</h1>
          <p className="text-gray-600 mt-2">Comprehensive view of all transactions</p>
        </div>

        <DataTable
          columns={columns}
          data={salesData}
          loading={loading}
          title="Sales Transactions"
        />
      </div>
    </Layout>
  );
}

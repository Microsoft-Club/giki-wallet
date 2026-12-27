import { apiClient } from '@/lib/axios';
import { queryMockTransactions } from './mockData';
import type { PadelTransaction, PadelTransactionsQuery, PadelTransactionsResponse } from './types';

/**
 * The padel transactions API (issue #6) is not built yet, so this serves demo
 * data by default. Set VITE_PADEL_MOCK=false to call the real endpoint.
 */
export const USE_PADEL_TXNS_MOCK = import.meta.env.VITE_PADEL_MOCK !== 'false';

export async function getPadelTransactions(q: PadelTransactionsQuery): Promise<PadelTransactionsResponse> {
    if (USE_PADEL_TXNS_MOCK) {
        await new Promise((r) => setTimeout(r, 250));
        return queryMockTransactions(q);
    }
    const res = await apiClient.get<PadelTransactionsResponse>('/padel/admin/transactions', {
        params: {
            start_date: q.startDate,
            end_date: q.endDate,
            page: q.page,
            page_size: q.pageSize,
            type: q.type,
            search: q.search || undefined,
        },
    });
    return res.data;
}

const EXPORT_PAGE_SIZE = 500;
const EXPORT_MAX_ROWS = 10_000;

/** Every row matching the filters (not just the visible page), for CSV export. */
export async function getAllPadelTransactions(q: Omit<PadelTransactionsQuery, 'page' | 'pageSize'>): Promise<PadelTransaction[]> {
    const rows: PadelTransaction[] = [];
    for (let page = 1; rows.length < EXPORT_MAX_ROWS; page++) {
        const res = await getPadelTransactions({ ...q, page, pageSize: EXPORT_PAGE_SIZE });
        rows.push(...res.data);
        if (rows.length >= res.total_count || res.data.length === 0) break;
    }
    return rows;
}

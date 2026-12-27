import { addDays, format } from 'date-fns';
import { apiClient } from '@/lib/axios';
import { buildMockWeek } from './mockData';
import type { AdminWeeklySlotsResponse } from './types';

/**
 * The admin slots endpoint (PR #18) is not on main right now, so this serves
 * demo data by default. Set VITE_PADEL_MOCK=false to call the real API.
 */
export const USE_PADEL_SLOTS_MOCK = import.meta.env.VITE_PADEL_MOCK !== 'false';

export async function getAdminWeeklySlots(weekStart: Date): Promise<AdminWeeklySlotsResponse> {
    if (USE_PADEL_SLOTS_MOCK) {
        await new Promise((r) => setTimeout(r, 300));
        return buildMockWeek(weekStart);
    }
    const res = await apiClient.get<AdminWeeklySlotsResponse>('/padel/admin/slots', {
        params: {
            start_date: format(weekStart, 'yyyy-MM-dd'),
            end_date: format(addDays(weekStart, 6), 'yyyy-MM-dd'),
        },
    });
    return res.data;
}

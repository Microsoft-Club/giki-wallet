import type { ApiTransaction } from '../api';

/**
 * Sample padel ledger entries for local development, shown only when
 * VITE_PADEL_MOCK=true. The backend does not emit padel ledger types yet,
 * so without this a dev wallet has no padel rows to look at.
 * Never enabled by default: real users only ever see their real history.
 */
export const SHOW_PADEL_SAMPLES = import.meta.env.VITE_PADEL_MOCK === 'true';

export const buildPadelSamples = (now: Date = new Date()): ApiTransaction[] => {
    const at = (hoursAgo: number) => new Date(now.getTime() - hoursAgo * 3_600_000).toISOString();
    return [
        {
            id: 'sample-padel-1',
            amount: -500,
            balance_after: 1250,
            type: 'PADEL_BOOKING',
            reference_id: 'PDL-4821',
            description: 'Court 2 · 20:00 – 21:00 slot',
            created_at: at(2),
        },
        {
            id: 'sample-padel-2',
            amount: -100,
            balance_after: 1150,
            type: 'PADEL_BALL_PICKER',
            reference_id: 'PDL-4821',
            description: 'Ball picker · Court 2',
            created_at: at(2),
        },
        {
            id: 'sample-padel-3',
            amount: 500,
            balance_after: 1750,
            type: 'PADEL_REFUND',
            reference_id: 'PDL-4710',
            description: 'Court 1 · 17:00 slot · cancelled 3h+ before start',
            created_at: at(50),
        },
        {
            id: 'sample-padel-4',
            amount: 500,
            balance_after: 1250,
            type: 'PADEL_ADMIN_REFUND',
            reference_id: 'PDL-4655',
            description: 'Court 1 · 09:00 slot · court maintenance',
            created_at: at(120),
        },
        {
            id: 'sample-padel-5',
            amount: -500,
            balance_after: 750,
            type: 'PADEL_BOOKING',
            reference_id: 'PDL-4655',
            description: 'Court 1 · 09:00 – 10:00 slot',
            created_at: at(150),
        },
    ];
};

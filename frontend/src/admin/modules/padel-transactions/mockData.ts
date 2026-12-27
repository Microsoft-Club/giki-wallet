import { addDays, format } from 'date-fns';
import type { PadelTransaction, PadelTransactionsQuery, PadelTransactionsResponse } from './types';

/**
 * Demo padel transactions (issue #5: "use mock transaction records until
 * backend integration"). A fixed, seeded history covering the last 120 days
 * and the next 7, so date filters, paging and totals all have data.
 */

const SLOT_PRICE = 500;
const BALL_PICKER_DEMO_FEE = 100; // demo only: the real fee is still to be decided

const PEOPLE = [
    ['Ali Raza', 'ali.raza'],
    ['Fatima Noor', 'fatima.noor'],
    ['Bilal Mahmood', 'bilal.mahmood'],
    ['Hamza Khan', 'hamza.khan'],
    ['Saad Ahmed', 'saad.ahmed'],
    ['Zainab Farooq', 'zainab.farooq'],
    ['Usman Tariq', 'usman.tariq'],
    ['Ayesha Siddiqui', 'ayesha.siddiqui'],
    ['Hira Qureshi', 'hira.qureshi'],
    ['Maryam Javed', 'maryam.javed'],
] as const;

const rng = (seed: number) => () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pad = (n: number) => String(n).padStart(2, '0');

let cache: PadelTransaction[] | null = null;

const buildAll = (): PadelTransaction[] => {
    const rand = rng(20261227);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const out: PadelTransaction[] = [];
    let seq = 1000;

    for (let d = -120; d <= 7; d++) {
        const day = addDays(today, d);
        const perDay = 3 + Math.floor(rand() * 6);
        for (let i = 0; i < perDay; i++) {
            const [name, handle] = PEOPLE[Math.floor(rand() * PEOPLE.length)];
            const slotDay = addDays(day, Math.floor(rand() * 4));
            const hour = 8 + Math.floor(rand() * 14);
            const paidAt = new Date(day);
            paidAt.setHours(8 + Math.floor(rand() * 14), Math.floor(rand() * 60), Math.floor(rand() * 60));
            if (paidAt.getTime() > Date.now()) continue;
            const ref = `PDL-${++seq}`;
            const base = {
                reference: ref,
                user_name: name,
                user_email: `${handle}@giki.edu.pk`,
                slot_date: format(slotDay, 'yyyy-MM-dd'),
                start_time: `${pad(hour)}:00`,
            };
            out.push({ ...base, id: `PTX-${seq}-B`, created_at: paidAt.toISOString(), type: 'BOOKING', amount: SLOT_PRICE.toFixed(2), status: 'PAID' });
            const picker = rand() < 0.3;
            if (picker) {
                out.push({ ...base, id: `PTX-${seq}-P`, created_at: paidAt.toISOString(), type: 'BALL_PICKER', amount: BALL_PICKER_DEMO_FEE.toFixed(2), status: 'PAID' });
            }
            if (rand() < 0.08) {
                const refundAt = new Date(paidAt.getTime() + (1 + Math.floor(rand() * 20)) * 3_600_000);
                if (refundAt.getTime() <= Date.now()) {
                    const refunded = SLOT_PRICE + (picker ? BALL_PICKER_DEMO_FEE : 0);
                    out.push({
                        ...base,
                        id: `PTX-${seq}-R`,
                        created_at: refundAt.toISOString(),
                        type: 'REFUND',
                        amount: (-refunded).toFixed(2),
                        status: 'REFUNDED',
                        cancelled_by: rand() < 0.3 ? 'ADMIN' : 'USER',
                    });
                }
            }
        }
    }
    return out.sort((a, b) => b.created_at.localeCompare(a.created_at));
};

export const queryMockTransactions = (q: PadelTransactionsQuery): PadelTransactionsResponse => {
    cache ??= buildAll();
    const inRange = cache.filter((t) => {
        const day = format(new Date(t.created_at), 'yyyy-MM-dd');
        return day >= q.startDate && day <= q.endDate;
    });

    const sum = (list: PadelTransaction[]) => list.reduce((s, t) => s + Math.abs(Number(t.amount)), 0);
    const bookings = inRange.filter((t) => t.type === 'BOOKING');
    const pickers = inRange.filter((t) => t.type === 'BALL_PICKER');
    const refunds = inRange.filter((t) => t.type === 'REFUND');
    const summary = {
        total_collected: (sum(bookings) + sum(pickers) - sum(refunds)).toFixed(2),
        bookings: { count: bookings.length, amount: sum(bookings).toFixed(2) },
        ball_picker: { count: pickers.length, amount: sum(pickers).toFixed(2) },
        refunds: { count: refunds.length, amount: sum(refunds).toFixed(2) },
    };

    const s = q.search?.trim().toLowerCase();
    const filtered = inRange.filter(
        (t) =>
            (!q.type || t.type === q.type) &&
            (!s || [t.user_name, t.user_email, t.reference, t.id].some((v) => v.toLowerCase().includes(s)))
    );
    const start = (q.page - 1) * q.pageSize;
    return { data: filtered.slice(start, start + q.pageSize), total_count: filtered.length, summary };
};

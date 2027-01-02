import { addDays, format } from 'date-fns';
import type { AdminSlot, AdminWeeklySlotsResponse } from './types';

/**
 * Demo week of padel slots (issue #1: "use hardcoded demo/mock slot data until
 * backend API integration is complete"). Seeded by the week's start date, so
 * the same week always shows the same bookings.
 */

const FIRST_HOUR = 8;
const LAST_HOUR = 21; // last slot starts at 21:00
const SLOT_PRICE = 500;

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

const SOCIETIES = ['GIKI Sports Society', 'Microsoft Club', ''];

/** Small deterministic PRNG (mulberry32). */
const rng = (seed: number) => () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const pad = (n: number) => String(n).padStart(2, '0');

export const buildMockWeek = (weekStart: Date): AdminWeeklySlotsResponse => {
    const startKey = format(weekStart, 'yyyy-MM-dd');
    const rand = rng(Number(startKey.replace(/-/g, '')));
    const slots: AdminSlot[] = [];

    for (let d = 0; d < 7; d++) {
        const date = format(addDays(weekStart, d), 'yyyy-MM-dd');
        for (let h = FIRST_HOUR; h <= LAST_HOUR; h++) {
            // Evenings are busier than mornings.
            const busy = h >= 17 ? 0.75 : h >= 12 ? 0.45 : 0.35;
            const booked = rand() < busy;
            const id = `${date}-${pad(h)}`;
            const slot: AdminSlot = {
                slot_id: `mock-slot-${id}`,
                slot_date: date,
                start_time: `${pad(h)}:00`,
                end_time: `${pad(h + 1)}:00`,
                availability_status: booked ? 'BOOKED' : 'FREE',
                booking: null,
            };
            if (booked) {
                const [name, handle] = PEOPLE[Math.floor(rand() * PEOPLE.length)];
                const ballPicker = rand() < 0.3;
                const bookedAt = addDays(new Date(`${date}T${pad(h)}:00:00`), -(1 + Math.floor(rand() * 4)));
                slot.booking = {
                    booking_id: `mock-booking-${id}`,
                    user_id: `mock-user-${handle}`,
                    user_name: name,
                    user_email: `${handle}@giki.edu.pk`,
                    ball_picker: ballPicker,
                    payment: SLOT_PRICE.toFixed(2),
                    society_name: SOCIETIES[Math.floor(rand() * SOCIETIES.length)] || undefined,
                    booked_at: bookedAt.toISOString(),
                };
            }
            slots.push(slot);
        }
    }

    const booked = slots.filter((s) => s.availability_status === 'BOOKED').length;
    return {
        start_date: startKey,
        end_date: format(addDays(weekStart, 6), 'yyyy-MM-dd'),
        summary: { total: slots.length, booked, free: slots.length - booked },
        slots,
    };
};

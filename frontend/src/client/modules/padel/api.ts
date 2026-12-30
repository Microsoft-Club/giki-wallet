import { formatInTimeZone } from 'date-fns-tz';
import { apiClient } from '@/lib/axios';
import type {
    CancelPadelBookingResponse,
    CreatePadelBookingRequest,
    CreatePadelBookingResponse,
    PadelBooking,
    PadelBookingErrorCode,
} from './types';
import { GIKI_TIMEZONE, canCancelForRefund, findActiveBookingOnDay, getRefundAmount, getSlotStart } from './utils';

/**
 * The padel user endpoints are not in the backend yet, so this module serves
 * mock data by default. Set VITE_PADEL_MOCK=false once these routes exist:
 *
 *   GET  /padel/bookings/me                  -> PadelBooking[]
 *   POST /padel/bookings/:booking_id/cancel  -> CancelPadelBookingResponse
 *   POST /padel/bookings                     -> CreatePadelBookingResponse
 *        body: CreatePadelBookingRequest; on refusal a 4xx whose body has
 *        { code: PadelBookingErrorCode, message }
 *
 * The backend must enforce the 3-hour refund cutoff, one booking per person
 * per day, and the slot price itself; the UI checks only explain the rules.
 */
export const USE_PADEL_MOCK = import.meta.env.VITE_PADEL_MOCK !== 'false';

export async function getMyPadelBookings(): Promise<PadelBooking[]> {
    if (USE_PADEL_MOCK) return mock.list();
    const res = await apiClient.get<PadelBooking[]>('/padel/bookings/me');
    return res.data;
}

export async function cancelPadelBooking(bookingId: string): Promise<CancelPadelBookingResponse> {
    if (USE_PADEL_MOCK) return mock.cancel(bookingId);
    const res = await apiClient.post<CancelPadelBookingResponse>(`/padel/bookings/${bookingId}/cancel`);
    return res.data;
}

/** Price of one 1-hour slot, in G-Bux. */
export const SLOT_PRICE = 500;

/**
 * Ball picker add-on fee in G-Bux. Still to be decided, so it is null and the
 * UI shows "[FEE]". Set it here (or serve it from the backend) once agreed.
 */
export const BALL_PICKER_FEE: number | null = null;

export class PadelBookingError extends Error {
    readonly code: PadelBookingErrorCode;

    constructor(code: PadelBookingErrorCode, message: string) {
        super(message);
        this.name = 'PadelBookingError';
        this.code = code;
    }
}

export async function createPadelBooking(req: CreatePadelBookingRequest): Promise<CreatePadelBookingResponse> {
    if (USE_PADEL_MOCK) return mock.create(req);
    try {
        const res = await apiClient.post<CreatePadelBookingResponse>('/padel/bookings', req);
        return res.data;
    } catch (err) {
        const data = (err as { response?: { data?: { code?: PadelBookingErrorCode; message?: string } } }).response?.data;
        if (data?.code) throw new PadelBookingError(data.code, data.message ?? 'Booking failed');
        throw err;
    }
}

// ---------------------------------------------------------------------------
// Mock data, generated relative to "now" so every state is visible in dev:
// one booking past its refund cutoff, one still cancellable, and history.
// ---------------------------------------------------------------------------

const mock = (() => {
    const hour = 60 * 60 * 1000;
    const day = 24 * hour;

    const makeSlot = (start: Date) => ({
        slot_date: formatInTimeZone(start, GIKI_TIMEZONE, 'yyyy-MM-dd'),
        start_time: formatInTimeZone(start, GIKI_TIMEZONE, 'HH:00'),
        end_time: formatInTimeZone(new Date(start.getTime() + hour), GIKI_TIMEZONE, 'HH:00'),
    });

    const roundUpToHour = (d: Date) => {
        const r = new Date(d);
        r.setMinutes(0, 0, 0);
        return new Date(r.getTime() + hour);
    };

    const now = new Date();
    const soon = roundUpToHour(new Date(now.getTime() + hour)); // ~2h away: refund window closed
    const tomorrow = roundUpToHour(new Date(now.getTime() + day)); // refund window open

    let bookings: PadelBooking[] = [
        {
            booking_id: 'mock-4821',
            booking_code: 'PDL-4821',
            court_name: 'Court 2',
            ...makeSlot(soon),
            ball_picker: false,
            slot_price: SLOT_PRICE,
            ball_picker_fee: null,
            payment: SLOT_PRICE,
            is_cancelled: false,
            created_at: new Date(now.getTime() - 6 * hour).toISOString(),
        },
        {
            booking_id: 'mock-4907',
            booking_code: 'PDL-4907',
            court_name: 'Court 1',
            ...makeSlot(tomorrow),
            ball_picker: true,
            slot_price: SLOT_PRICE,
            ball_picker_fee: null,
            payment: SLOT_PRICE,
            is_cancelled: false,
            created_at: new Date(now.getTime() - 2 * hour).toISOString(),
        },
        {
            booking_id: 'mock-4790',
            booking_code: 'PDL-4790',
            court_name: 'Court 2',
            ...makeSlot(new Date(now.getTime() - 2 * day)),
            ball_picker: false,
            slot_price: SLOT_PRICE,
            ball_picker_fee: null,
            payment: SLOT_PRICE,
            is_cancelled: false,
            created_at: new Date(now.getTime() - 3 * day).toISOString(),
        },
        {
            booking_id: 'mock-4710',
            booking_code: 'PDL-4710',
            court_name: 'Court 1',
            ...makeSlot(new Date(now.getTime() - 5 * day)),
            ball_picker: false,
            slot_price: SLOT_PRICE,
            ball_picker_fee: null,
            payment: SLOT_PRICE,
            is_cancelled: true,
            cancelled_by: 'USER',
            refunded_amount: SLOT_PRICE,
            created_at: new Date(now.getTime() - 6 * day).toISOString(),
        },
        {
            booking_id: 'mock-4655',
            booking_code: 'PDL-4655',
            court_name: 'Court 1',
            ...makeSlot(new Date(now.getTime() - 7 * day)),
            ball_picker: false,
            slot_price: SLOT_PRICE,
            ball_picker_fee: null,
            payment: SLOT_PRICE,
            is_cancelled: true,
            cancelled_by: 'ADMIN',
            refunded_amount: SLOT_PRICE,
            created_at: new Date(now.getTime() - 8 * day).toISOString(),
        },
    ];

    const delay = <T,>(value: T) => new Promise<T>((resolve) => setTimeout(() => resolve(value), 400));

    return {
        list: () => delay(bookings.map((b) => ({ ...b }))),
        create: async (req: CreatePadelBookingRequest): Promise<CreatePadelBookingResponse> => {
            if (getSlotStart(req).getTime() <= Date.now()) {
                throw new PadelBookingError('SLOT_IN_PAST', 'This slot has already started.');
            }
            if (findActiveBookingOnDay(bookings, req.slot_date)) {
                throw new PadelBookingError('ALREADY_BOOKED_TODAY', 'You already have a padel booking on this day.');
            }
            const taken = bookings.some(
                (b) =>
                    !b.is_cancelled &&
                    b.court_name === req.court_name &&
                    b.slot_date === req.slot_date &&
                    b.start_time.slice(0, 5) === req.start_time.slice(0, 5)
            );
            if (taken) throw new PadelBookingError('SLOT_TAKEN', 'Someone else just booked this slot.');
            const fee = req.ball_picker ? (BALL_PICKER_FEE ?? 0) : 0;
            const code = `PDL-${Math.floor(1000 + Math.random() * 9000)}`;
            const booking: PadelBooking = {
                booking_id: `mock-${code}`,
                booking_code: code,
                ...req,
                slot_price: SLOT_PRICE,
                ball_picker_fee: req.ball_picker ? BALL_PICKER_FEE : null,
                payment: SLOT_PRICE + fee,
                is_cancelled: false,
                created_at: new Date().toISOString(),
            };
            bookings = [...bookings, booking];
            return delay({ booking });
        },
        cancel: async (bookingId: string): Promise<CancelPadelBookingResponse> => {
            const booking = bookings.find((b) => b.booking_id === bookingId);
            if (!booking) throw new Error('Booking not found');
            if (!canCancelForRefund(booking)) {
                throw new Error(
                    'This booking can no longer be cancelled. Refunds close 3 hours before the slot starts.'
                );
            }
            const refunded = getRefundAmount(booking);
            bookings = bookings.map((b) =>
                b.booking_id === bookingId
                    ? { ...b, is_cancelled: true, cancelled_by: 'USER', refunded_amount: refunded }
                    : b
            );
            return delay({ booking_id: bookingId, refunded_amount: refunded });
        },
    };
})();

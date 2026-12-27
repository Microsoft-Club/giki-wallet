import { useEffect, useState } from 'react';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import type { PadelBooking, PadelBookingStatus } from './types';

export const GIKI_TIMEZONE = 'Asia/Karachi';

/** Users get a full refund only if they cancel at least this many hours before the slot starts. */
export const REFUND_CUTOFF_HOURS = 3;
const CUTOFF_MS = REFUND_CUTOFF_HOURS * 60 * 60 * 1000;

const normaliseTime = (t: string) => (t.length === 5 ? `${t}:00` : t);

export const getSlotStart = (b: Pick<PadelBooking, 'slot_date' | 'start_time'>) =>
    fromZonedTime(`${b.slot_date}T${normaliseTime(b.start_time)}`, GIKI_TIMEZONE);

export const getSlotEnd = (b: Pick<PadelBooking, 'slot_date' | 'end_time'>) =>
    fromZonedTime(`${b.slot_date}T${normaliseTime(b.end_time)}`, GIKI_TIMEZONE);

/** Last moment a user can cancel and still get a refund. */
export const getRefundCutoff = (b: Pick<PadelBooking, 'slot_date' | 'start_time'>) =>
    new Date(getSlotStart(b).getTime() - CUTOFF_MS);

export const canCancelForRefund = (b: PadelBooking, now: Date = new Date()) =>
    !b.is_cancelled && now.getTime() < getRefundCutoff(b).getTime();

export const getBookingStatus = (b: PadelBooking, now: Date = new Date()): PadelBookingStatus => {
    if (b.is_cancelled) return b.cancelled_by === 'ADMIN' ? 'CANCELLED_BY_ADMIN' : 'REFUNDED';
    const t = now.getTime();
    if (t >= getSlotEnd(b).getTime()) return 'PLAYED';
    if (t >= getSlotStart(b).getTime()) return 'IN_PROGRESS';
    if (t < getRefundCutoff(b).getTime()) return 'UPCOMING_CANCELLABLE';
    return 'UPCOMING_LOCKED';
};

/** The user's non-cancelled booking on a given day, if any (one booking per person per day). */
export const findActiveBookingOnDay = (bookings: PadelBooking[], slotDate: string) =>
    bookings.find((b) => !b.is_cancelled && b.slot_date === slotDate);

export const isUpcoming = (status: PadelBookingStatus) =>
    status === 'UPCOMING_CANCELLABLE' || status === 'UPCOMING_LOCKED' || status === 'IN_PROGRESS';

/** Amount that goes back to the wallet on cancellation (slot + ball picker). */
export const getRefundAmount = (b: PadelBooking) => b.payment;

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

export const formatGBux = (amount: number) => `${amount.toLocaleString('en-US')} G-Bux`;

export const formatFee = (fee: number | null) => (fee == null ? '[FEE]' : fee.toLocaleString('en-US'));

const sameZonedDay = (a: Date, b: Date) =>
    formatInTimeZone(a, GIKI_TIMEZONE, 'yyyy-MM-dd') === formatInTimeZone(b, GIKI_TIMEZONE, 'yyyy-MM-dd');

/** "Today, 12 Dec" / "Tomorrow, 13 Dec" / "Sun, 13 Dec" */
export const formatSlotDay = (b: Pick<PadelBooking, 'slot_date' | 'start_time'>, now: Date = new Date()) => {
    const start = getSlotStart(b);
    const dayMonth = formatInTimeZone(start, GIKI_TIMEZONE, 'd MMM');
    if (sameZonedDay(start, now)) return `Today, ${dayMonth}`;
    if (sameZonedDay(start, new Date(now.getTime() + 24 * 60 * 60 * 1000))) return `Tomorrow, ${dayMonth}`;
    return formatInTimeZone(start, GIKI_TIMEZONE, 'EEE, d MMM');
};

export const formatSlotTimeRange = (b: Pick<PadelBooking, 'slot_date' | 'start_time' | 'end_time'>) =>
    `${formatInTimeZone(getSlotStart(b), GIKI_TIMEZONE, 'HH:mm')} – ${formatInTimeZone(getSlotEnd(b), GIKI_TIMEZONE, 'HH:mm')}`;

/** "Sun 13 Dec, 14:00", or "14:00 today" when the cutoff is today. */
export const formatCutoff = (cutoff: Date, now: Date = new Date()) => {
    const time = formatInTimeZone(cutoff, GIKI_TIMEZONE, 'HH:mm');
    if (sameZonedDay(cutoff, now)) return `${time} today`;
    return `${formatInTimeZone(cutoff, GIKI_TIMEZONE, 'EEE d MMM')}, ${time}`;
};

/** "2h 10m", "20h 50m", "3d 4h", "less than a minute" */
export const formatDuration = (ms: number) => {
    if (ms < 60_000) return 'less than a minute';
    const totalMinutes = Math.floor(ms / 60_000);
    const days = Math.floor(totalMinutes / (60 * 24));
    const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
    const minutes = totalMinutes % 60;
    if (days > 0) return `${days}d ${hours}h`;
    if (hours > 0) return `${hours}h ${minutes}m`;
    return `${minutes}m`;
};

/** Re-renders the caller every `intervalMs` so countdowns and cutoffs stay accurate. */
export const useNow = (intervalMs = 30_000) => {
    const [now, setNow] = useState(() => new Date());
    useEffect(() => {
        const id = window.setInterval(() => setNow(new Date()), intervalMs);
        return () => window.clearInterval(id);
    }, [intervalMs]);
    return now;
};

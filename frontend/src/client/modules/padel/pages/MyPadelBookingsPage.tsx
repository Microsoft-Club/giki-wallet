import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Info, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { usePadelBookingsStore } from '../store';
import type { PadelBooking } from '../types';
import { PadelBookingCard } from '../components/PadelBookingCard';
import { CancelPadelBookingModal } from '../components/CancelPadelBookingModal';
import {
    formatGBux,
    formatSlotDay,
    formatSlotTimeRange,
    getBookingStatus,
    getSlotStart,
    isUpcoming,
    REFUND_CUTOFF_HOURS,
    useNow,
} from '../utils';

const HISTORY_CHIPS = {
    PLAYED: { text: 'Played', className: 'bg-slate-100 text-slate-600' },
    REFUNDED: { text: 'Refunded', className: 'bg-accent/10 text-teal-800' },
    CANCELLED_BY_ADMIN: { text: 'Cancelled by admin', className: 'bg-amber-50 text-amber-800' },
} as const;

export const MyPadelBookingsPage = () => {
    const navigate = useNavigate();
    const now = useNow();
    const { bookings, loading, error, cancellingId, fetchMyBookings, cancelBooking } = usePadelBookingsStore();
    const [toCancel, setToCancel] = useState<PadelBooking | null>(null);

    useEffect(() => {
        void fetchMyBookings();
    }, [fetchMyBookings]);

    const { upcoming, history } = useMemo(() => {
        const up: PadelBooking[] = [];
        const past: PadelBooking[] = [];
        bookings.forEach((b) => (isUpcoming(getBookingStatus(b, now)) ? up : past).push(b));
        up.sort((a, b) => getSlotStart(a).getTime() - getSlotStart(b).getTime());
        past.sort((a, b) => getSlotStart(b).getTime() - getSlotStart(a).getTime());
        return { upcoming: up, history: past };
    }, [bookings, now]);

    const handleConfirmCancel = async (booking: PadelBooking) => {
        const ok = await cancelBooking(booking.booking_id);
        if (ok) setToCancel(null);
    };

    return (
        <div className="max-w-5xl mx-auto px-4 md:px-0 pb-20 flex flex-col gap-6">
            <div className="flex justify-between items-center gap-4">
                <h1 className="border-l-4 border-accent pl-4 text-2xl md:text-[26px] font-black uppercase tracking-tighter text-primary leading-tight">
                    My padel bookings
                </h1>
                <button
                    type="button"
                    onClick={() => navigate('/padel')}
                    className="h-11 px-5 rounded-full bg-primary text-white text-sm font-semibold hover:bg-primary/90 whitespace-nowrap"
                >
                    + Book a court
                </button>
            </div>

            <div className="flex gap-3 items-start rounded-[20px] px-5 py-4 text-sm leading-relaxed bg-accent/5 border border-accent/20 text-teal-900">
                <Info className="w-5 h-5 shrink-0 mt-0.5 text-teal-700" />
                <p>
                    <b className="text-teal-950">Cancellation rule:</b> cancel up to{' '}
                    <b>{REFUND_CUTOFF_HOURS} hours before</b> your slot and the full amount goes back to your G-Bux
                    wallet. After that, the booking can't be cancelled or refunded.
                </p>
            </div>

            {error && (
                <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800 flex justify-between items-center gap-4">
                    <span>{error}</span>
                    <button type="button" onClick={() => void fetchMyBookings()} className="font-semibold underline">
                        Try again
                    </button>
                </div>
            )}

            <section className="flex flex-col gap-4">
                <div className="flex items-center justify-between">
                    <h2 className="text-xs font-extrabold tracking-[0.12em] uppercase text-slate-500">Upcoming</h2>
                    {loading && bookings.length > 0 && (
                        <span className="text-xs text-slate-400 flex items-center gap-1.5">
                            <Loader2 className="w-3 h-3 animate-spin" /> Syncing…
                        </span>
                    )}
                </div>

                {loading && bookings.length === 0 ? (
                    [0, 1].map((i) => <div key={i} className="h-36 rounded-3xl bg-slate-100 animate-pulse" />)
                ) : upcoming.length === 0 ? (
                    <div className="text-center py-10 bg-white rounded-3xl border border-dashed border-slate-200">
                        <p className="text-sm text-slate-500">No upcoming padel games.</p>
                    </div>
                ) : (
                    upcoming.map((b) => (
                        <PadelBookingCard key={b.booking_id} booking={b} now={now} onCancelClick={setToCancel} />
                    ))
                )}
            </section>

            {history.length > 0 && (
                <section className="flex flex-col gap-3">
                    <h2 className="text-xs font-extrabold tracking-[0.12em] uppercase text-slate-500">
                        Past &amp; cancelled
                    </h2>
                    <div className="bg-white border border-slate-100 rounded-3xl shadow-sm px-6 py-1">
                        {history.map((b) => {
                            const status = getBookingStatus(b, now) as keyof typeof HISTORY_CHIPS;
                            const chip = HISTORY_CHIPS[status] ?? HISTORY_CHIPS.PLAYED;
                            const refunded = b.is_cancelled;
                            const amount = refunded ? (b.refunded_amount ?? b.payment) : b.payment;
                            return (
                                <div
                                    key={b.booking_id}
                                    className="flex justify-between items-center py-4 border-b border-slate-100 last:border-b-0 gap-4"
                                >
                                    <div className="min-w-0">
                                        <b className="text-[15px]">
                                            {b.court_name} · {formatSlotDay(b, now)}
                                        </b>
                                        <div className="text-[13px] text-slate-500 mt-0.5">{formatSlotTimeRange(b)}</div>
                                    </div>
                                    <div className="flex flex-col sm:flex-row items-end sm:items-center gap-1.5 sm:gap-3.5 shrink-0">
                                        <b className="whitespace-nowrap">
                                            {refunded ? '+' : '−'}
                                            {formatGBux(amount)}
                                        </b>
                                        <span
                                            className={cn(
                                                'inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-extrabold tracking-wider uppercase whitespace-nowrap',
                                                chip.className
                                            )}
                                        >
                                            {chip.text}
                                        </span>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </section>
            )}

            <CancelPadelBookingModal
                booking={toCancel}
                now={now}
                isCancelling={!!toCancel && cancellingId === toCancel.booking_id}
                onClose={() => setToCancel(null)}
                onConfirm={(b) => void handleConfirmCancel(b)}
            />
        </div>
    );
};

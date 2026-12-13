import { Lock, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { PadelBooking } from '../types';
import {
    formatCutoff,
    formatDuration,
    formatSlotDay,
    formatSlotTimeRange,
    getBookingStatus,
    getRefundCutoff,
    getSlotStart,
    REFUND_CUTOFF_HOURS,
} from '../utils';

interface PadelBookingCardProps {
    booking: PadelBooking;
    now: Date;
    onCancelClick: (booking: PadelBooking) => void;
}

const Detail = ({ label, value }: { label: string; value: string }) => (
    <span className="border border-gray-700 rounded-[10px] px-2.5 py-1.5 whitespace-nowrap">
        <span className="text-gray-400">{label} </span>
        <b className="font-bold">{value}</b>
    </span>
);

export const PadelBookingCard = ({ booking, now, onCancelClick }: PadelBookingCardProps) => {
    const status = getBookingStatus(booking, now);
    const start = getSlotStart(booking);
    const cutoff = getRefundCutoff(booking);
    const isCancellable = status === 'UPCOMING_CANCELLABLE';

    const dayLabel = formatSlotDay(booking, now);
    const isTomorrow = dayLabel.startsWith('Tomorrow');

    let chip: { text: string; className: string };
    if (status === 'IN_PROGRESS') {
        chip = { text: 'In progress', className: 'bg-amber-50 text-amber-800' };
    } else if (status === 'UPCOMING_LOCKED') {
        chip = { text: `Starts in ${formatDuration(start.getTime() - now.getTime())}`, className: 'bg-amber-50 text-amber-800' };
    } else if (isTomorrow) {
        chip = { text: 'Tomorrow', className: 'bg-accent/10 text-teal-800' };
    } else {
        chip = { text: `Starts in ${formatDuration(start.getTime() - now.getTime())}`, className: 'bg-accent/10 text-teal-800' };
    }

    return (
        <article className="flex flex-col md:flex-row rounded-3xl overflow-hidden shadow-[0_8px_24px_rgba(15,23,42,0.08)]">
            {/* Ticket body */}
            <div className="relative flex-1 bg-gray-900 text-white px-6 py-5 md:px-7 md:py-6 flex gap-5 items-center overflow-hidden">
                <div className="pointer-events-none absolute -top-32 -right-32 w-64 h-64 rounded-full bg-white/5 blur-3xl" />
                <span className="relative hidden sm:flex w-16 h-16 shrink-0 rounded-full bg-white items-center justify-center overflow-hidden">
                    <img src="/giki_crest.png" alt="GIKI crest" className="w-[88%] h-[88%] object-contain" />
                </span>
                <div className="relative min-w-0">
                    <div className="text-[11px] font-bold tracking-[0.14em] text-gray-400">
                        PADEL · GIKI SPORTS COMPLEX
                    </div>
                    <div className="text-2xl md:text-[26px] font-extrabold mt-1">{booking.court_name}</div>
                    <div className="flex flex-wrap gap-2 mt-3 text-[13px]">
                        <Detail label="Date" value={dayLabel} />
                        <Detail label="Time" value={formatSlotTimeRange(booking)} />
                        <Detail label="Ball picker" value={booking.ball_picker ? 'Yes' : '—'} />
                        <Detail label="Code" value={booking.booking_code} />
                    </div>
                </div>
            </div>

            {/* Stub: cancellation state */}
            <div className="md:w-80 bg-white border-t-2 md:border-t-0 md:border-l-2 border-dashed border-slate-300 px-6 py-5 flex flex-col gap-2.5 justify-center">
                <span
                    className={cn(
                        'self-start inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-extrabold tracking-wider uppercase',
                        chip.className
                    )}
                >
                    {chip.text}
                </span>

                {isCancellable ? (
                    <>
                        <p className="text-[13px] text-slate-600 leading-snug">
                            Free cancellation until <b className="text-slate-900">{formatCutoff(cutoff, now)}</b>
                            {' · '}
                            {formatDuration(cutoff.getTime() - now.getTime())} left
                        </p>
                        <button
                            type="button"
                            onClick={() => onCancelClick(booking)}
                            className="h-10 rounded-full border border-red-200 bg-white text-red-700 text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-red-50 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
                        >
                            <X className="w-4 h-4" />
                            Cancel &amp; refund
                        </button>
                    </>
                ) : (
                    <>
                        <p className="text-[13px] text-amber-800 leading-snug">
                            {status === 'IN_PROGRESS' ? (
                                'Your slot has started.'
                            ) : (
                                <>
                                    Refund cutoff passed at <b>{formatCutoff(cutoff, now)}</b> ({REFUND_CUTOFF_HOURS} hours before start).
                                </>
                            )}
                        </p>
                        <button
                            type="button"
                            disabled
                            aria-disabled="true"
                            className="h-10 rounded-full bg-gray-200 text-gray-500 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-not-allowed"
                        >
                            <Lock className="w-4 h-4" />
                            Cancellation closed
                        </button>
                    </>
                )}
            </div>
        </article>
    );
};

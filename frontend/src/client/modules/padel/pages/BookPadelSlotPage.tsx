import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, CalendarDays, Check, ChevronLeft, Clock, Info, LayoutGrid, Loader2, Lock, PersonStanding, Timer } from 'lucide-react';
import { formatInTimeZone } from 'date-fns-tz';
import { cn } from '@/lib/utils';
import { useWalletModuleStore } from '@/client/modules/wallet/store';
import { BALL_PICKER_FEE, PadelBookingError, SLOT_PRICE } from '../api';
import { usePadelBookingsStore } from '../store';
import type { PadelBooking, PadelSlotSelection } from '../types';
import {
    findActiveBookingOnDay,
    formatCutoff,
    formatFee,
    formatGBux,
    formatSlotDay,
    formatSlotTimeRange,
    getRefundCutoff,
    getSlotStart,
    GIKI_TIMEZONE,
    REFUND_CUTOFF_HOURS,
    useNow,
} from '../utils';

/**
 * Booking confirmation for one 1-hour padel slot (issue #13).
 *
 * The weekly calendar (#9) links here with the picked slot in the URL:
 *   /padel/book?court=Court%201&date=2026-12-28&start=17:00
 * The slot is always one hour, so the end time is derived from `start`.
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):00$/;

const parseSelection = (params: URLSearchParams): PadelSlotSelection | null => {
    const court = params.get('court')?.trim();
    const date = params.get('date') ?? '';
    const start = params.get('start') ?? '';
    if (!court || !DATE_RE.test(date) || !TIME_RE.test(start)) return null;
    const hour = Number(start.slice(0, 2));
    if (hour >= 23) return null; // a 1-hour slot must end the same day
    const end = `${String(hour + 1).padStart(2, '0')}:00`;
    return { court_name: court, slot_date: date, start_time: start, end_time: end };
};

const Tile = ({ icon: Icon, label, value }: { icon: typeof CalendarDays; label: string; value: string }) => (
    <div className="rounded-2xl border-[1.5px] border-primary bg-white px-3.5 py-3 shadow-[0_3px_0_#0F172A]">
        <Icon className="w-4 h-4 text-slate-500" />
        <div className="text-[11px] font-extrabold text-slate-500 tracking-wider mt-2">{label}</div>
        <div className="text-[15px] font-extrabold mt-0.5 whitespace-nowrap">{value}</div>
    </div>
);

const Row = ({ label, value, strong }: { label: string; value: string; strong?: boolean }) => (
    <div className="flex justify-between gap-3 text-sm">
        <span className={strong ? 'font-bold text-slate-900' : 'text-slate-500'}>{label}</span>
        <b className={cn('font-bold text-slate-900', strong && 'text-base')}>{value}</b>
    </div>
);

const Note = ({ tone, icon: Icon, children }: { tone: 'teal' | 'red' | 'amber'; icon: typeof Info; children: React.ReactNode }) => {
    const styles = {
        teal: 'bg-accent/5 border-accent/20 text-teal-900 [&_svg]:text-teal-700',
        red: 'bg-red-50 border-red-200 text-red-900 [&_svg]:text-red-700',
        amber: 'bg-amber-50 border-amber-200 text-amber-900 [&_svg]:text-amber-700',
    }[tone];
    return (
        <div className={cn('flex gap-3 items-start rounded-[20px] border px-5 py-4 text-sm leading-relaxed', styles)}>
            <Icon className="w-5 h-5 shrink-0 mt-0.5" />
            <div>{children}</div>
        </div>
    );
};

const SuccessView = ({ booking, now }: { booking: PadelBooking; now: Date }) => {
    const cutoff = getRefundCutoff(booking);
    return (
        <div className="flex flex-col items-center gap-6 pt-6 pb-10 text-center">
            <span className="w-[76px] h-[76px] rounded-full bg-accent/10 flex items-center justify-center">
                <Check className="w-10 h-10 text-teal-700" strokeWidth={2.6} />
            </span>
            <div>
                <h1 className="text-3xl md:text-[34px] font-black tracking-tight text-primary">BOOKING CONFIRMED</h1>
                <p className="text-slate-500 mt-1.5">
                    {booking.ball_picker
                        ? `${formatGBux(booking.slot_price)} + ball picker fee paid from your wallet.`
                        : `${formatGBux(booking.payment)} paid from your wallet.`}
                </p>
            </div>

            <div className="w-full max-w-3xl flex flex-col md:flex-row rounded-3xl overflow-hidden shadow-[0_12px_30px_rgba(15,23,42,0.12)] text-left">
                <div className="relative flex-1 bg-gray-900 text-white px-7 py-6 flex gap-5 items-center overflow-hidden">
                    <div className="pointer-events-none absolute -top-32 -right-32 w-64 h-64 rounded-full bg-white/5 blur-3xl" />
                    <span className="relative hidden sm:flex w-[70px] h-[70px] shrink-0 rounded-full bg-white items-center justify-center overflow-hidden">
                        <img src="/giki_crest.png" alt="GIKI crest" className="w-[88%] h-[88%] object-contain" />
                    </span>
                    <div className="relative min-w-0">
                        <div className="text-[11px] font-bold tracking-[0.14em] text-gray-400">PADEL · GIKI SPORTS COMPLEX</div>
                        <div className="text-[28px] font-extrabold mt-1">{booking.court_name}</div>
                        <div className="flex flex-wrap gap-2 mt-3 text-[13px]">
                            {[
                                ['Date', formatSlotDay(booking, now)],
                                ['Time', formatSlotTimeRange(booking)],
                                ...(booking.ball_picker ? [['Extra', 'Ball picker']] : []),
                            ].map(([k, v]) => (
                                <span key={k} className="border border-gray-700 rounded-[10px] px-2.5 py-1.5 whitespace-nowrap">
                                    <span className="text-gray-400">{k} </span>
                                    <b>{v}</b>
                                </span>
                            ))}
                        </div>
                    </div>
                </div>
                <div className="md:w-56 bg-white border-t-2 md:border-t-0 md:border-l-2 border-dashed border-slate-300 p-6 flex flex-col justify-center gap-1.5">
                    <div className="text-xs text-slate-500">Booking code</div>
                    <div className="text-[26px] font-black tracking-[0.08em]">{booking.booking_code}</div>
                    <div className="text-xs text-slate-500">Show this to the court guard.</div>
                </div>
            </div>

            <div className="w-full max-w-3xl text-left">
                <Note tone="amber" icon={Clock}>
                    Need to cancel? You get a full refund up to <b>{REFUND_CUTOFF_HOURS} hours before</b> your slot (until{' '}
                    <b>{formatCutoff(cutoff, now)}</b>).
                </Note>
            </div>

            <div className="flex flex-wrap justify-center gap-3">
                <Link to="/padel/booking" className="h-12 px-6 rounded-full bg-primary text-white text-sm font-semibold inline-flex items-center hover:bg-primary/90">
                    View my padel bookings
                </Link>
                <Link to="/padel" className="h-12 px-6 rounded-full border border-slate-200 bg-white text-sm font-semibold inline-flex items-center hover:bg-slate-50">
                    Back to padel
                </Link>
            </div>
        </div>
    );
};

export const BookPadelSlotPage = () => {
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const selection = useMemo(() => parseSelection(params), [params]);
    const now = useNow();

    const { bookings, loading, fetchMyBookings, createBooking, creating } = usePadelBookingsStore();
    const { balance, fetchBalance } = useWalletModuleStore();
    const [balanceKnown, setBalanceKnown] = useState(false);

    const [ballPicker, setBallPicker] = useState(false);
    const [confirmed, setConfirmed] = useState<PadelBooking | null>(null);
    const [error, setError] = useState<{ code?: string; message: string } | null>(null);
    const [loadedOnce, setLoadedOnce] = useState(false);

    useEffect(() => {
        void fetchMyBookings().finally(() => setLoadedOnce(true));
        void fetchBalance().then(() => setBalanceKnown(!useWalletModuleStore.getState().dataError));
    }, [fetchMyBookings, fetchBalance]);

    if (confirmed) return <SuccessView booking={confirmed} now={now} />;

    if (!selection) {
        return (
            <div className="max-w-xl mx-auto py-16 text-center flex flex-col items-center gap-4">
                <span className="w-14 h-14 rounded-full bg-slate-100 flex items-center justify-center">
                    <CalendarDays className="w-7 h-7 text-slate-500" />
                </span>
                <h1 className="text-xl font-black text-primary">Pick a slot first</h1>
                <p className="text-sm text-slate-500">Choose a day, a court and a free 1-hour slot on the weekly calendar, then come back here to confirm.</p>
                <Link to="/padel" className="h-11 px-6 rounded-full bg-primary text-white text-sm font-semibold inline-flex items-center">
                    Go to padel
                </Link>
            </div>
        );
    }

    const existing = findActiveBookingOnDay(bookings, selection.slot_date);
    const inPast = getSlotStart(selection).getTime() <= now.getTime();
    const feeKnown = BALL_PICKER_FEE != null;
    const total = SLOT_PRICE + (ballPicker ? (BALL_PICKER_FEE ?? 0) : 0);
    const shortOfFunds = balanceKnown && (!ballPicker || feeKnown) && balance < total;
    const blocked = !!existing || inPast || shortOfFunds || error?.code === 'SLOT_TAKEN';
    const checking = !loadedOnce && loading;

    const totalLabel = ballPicker && !feeKnown ? `${SLOT_PRICE.toLocaleString('en-US')} + [FEE] G-Bux` : formatGBux(total);

    const blockedReason = existing
        ? 'Booking blocked: one slot per person per day.'
        : inPast
          ? 'This slot has already started.'
          : shortOfFunds
            ? 'Not enough G-Bux in your wallet.'
            : error?.code === 'SLOT_TAKEN'
              ? 'This slot is no longer free.'
              : 'Paid instantly from your G-Bux wallet.';

    const handleConfirm = async () => {
        setError(null);
        try {
            const booking = await createBooking({ ...selection, ball_picker: ballPicker });
            setConfirmed(booking);
            void fetchBalance();
        } catch (err) {
            if (err instanceof PadelBookingError) {
                setError({ code: err.code, message: err.message });
                if (err.code === 'ALREADY_BOOKED_TODAY') void fetchMyBookings();
            } else {
                setError({ message: err instanceof Error ? err.message : 'Booking failed. Please try again.' });
            }
        }
    };

    return (
        <div className="max-w-5xl mx-auto w-full flex flex-col gap-5 pb-20">
            <button
                type="button"
                onClick={() => navigate(-1)}
                className="self-start text-sm font-semibold text-teal-700 hover:text-teal-800 inline-flex items-center gap-1.5"
            >
                <ChevronLeft className="w-4 h-4" />
                Back to calendar
            </button>
            <h1 className="border-l-4 border-accent pl-4 text-2xl md:text-[26px] font-black uppercase tracking-tighter text-primary leading-tight">
                Confirm your booking
            </h1>

            {existing && (
                <Note tone="red" icon={AlertCircle}>
                    <b className="text-base text-red-800">You already have a booking on {formatSlotDay(existing, now)}</b>
                    <div className="mt-1">
                        Each person can book one slot per day. Your booking that day is{' '}
                        <b>
                            {existing.court_name}, {formatSlotTimeRange(existing)}
                        </b>
                        . To take this slot instead, cancel that one in{' '}
                        <Link to="/padel/booking" className="font-semibold underline">
                            My padel bookings
                        </Link>{' '}
                        first.
                    </div>
                </Note>
            )}
            {!existing && inPast && (
                <Note tone="amber" icon={Clock}>
                    This slot has already started. Go back and pick a later one.
                </Note>
            )}
            {!existing && !inPast && error && error.code !== 'ALREADY_BOOKED_TODAY' && (
                <Note tone="red" icon={AlertCircle}>
                    <b>{error.code === 'SLOT_TAKEN' ? 'Someone else just booked this slot.' : 'Booking failed.'}</b>{' '}
                    {error.code === 'SLOT_TAKEN' ? 'Go back to the calendar and pick another free slot.' : error.message}
                </Note>
            )}

            <div className="flex flex-col lg:flex-row gap-6 items-start">
                <div className="flex-1 min-w-0 w-full flex flex-col gap-4">
                    <div className="bg-white border border-slate-100 rounded-3xl shadow-sm p-6">
                        <div className="text-[11px] font-extrabold tracking-[0.12em] uppercase text-slate-500">Your slot</div>
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-3.5">
                            <Tile icon={CalendarDays} label="DATE" value={formatInTimeZone(getSlotStart(selection), GIKI_TIMEZONE, 'EEE, d MMM')} />
                            <Tile icon={Clock} label="TIME" value={formatSlotTimeRange(selection)} />
                            <Tile icon={LayoutGrid} label="COURT" value={selection.court_name} />
                            <Tile icon={Timer} label="LENGTH" value="1 hour" />
                        </div>
                    </div>

                    <div
                        className={cn(
                            'bg-white border border-slate-100 rounded-3xl shadow-sm px-5 sm:px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4',
                            blocked && 'opacity-55'
                        )}
                    >
                        <div className="flex gap-4 items-center min-w-0">
                            <span className="hidden sm:flex w-[52px] h-[52px] rounded-full bg-gray-100 items-center justify-center shrink-0">
                                <PersonStanding className="w-6 h-6" />
                            </span>
                            <div>
                                <b className="text-[17px]">Add a ball picker</b>
                                <p className="text-[13.5px] text-slate-500 mt-0.5">
                                    Someone collects the balls so you keep playing.
                                    {!feeKnown && ' Extra fee still to be decided.'}
                                </p>
                            </div>
                        </div>
                        <div className="flex gap-3.5 items-center justify-between sm:justify-start shrink-0">
                            <b className="text-sm text-slate-600 whitespace-nowrap">+ {formatFee(BALL_PICKER_FEE)} G-Bux</b>
                            <button
                                type="button"
                                role="switch"
                                aria-checked={ballPicker}
                                aria-label="Add a ball picker"
                                disabled={blocked}
                                onClick={() => setBallPicker((v) => !v)}
                                className={cn(
                                    'w-12 h-7 rounded-full p-[3px] flex shrink-0 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40',
                                    ballPicker ? 'bg-accent justify-end' : 'bg-slate-300 justify-start',
                                    blocked && 'cursor-not-allowed'
                                )}
                            >
                                <span className="w-[22px] h-[22px] rounded-full bg-white shadow" />
                            </button>
                        </div>
                    </div>

                    <Note tone="teal" icon={Info}>
                        <b className="text-teal-950">Want to play for 2 hours?</b>
                        <br />
                        Every booking is 1 hour. For 2 hours, two different people each book one of the back-to-back slots. For example, you
                        book {selection.start_time} and a friend books {selection.end_time} on the same court.
                    </Note>

                    <p className="text-[13.5px] text-slate-500 flex gap-2 items-center">
                        <CalendarDays className="w-4 h-4 shrink-0" />
                        One booking per person per day · Free cancellation up to {REFUND_CUTOFF_HOURS} hours before.
                    </p>
                </div>

                <aside className="w-full lg:w-[340px] shrink-0 bg-white border border-slate-100 rounded-3xl shadow-sm p-6 flex flex-col gap-3.5">
                    <div className="text-[11px] font-extrabold tracking-[0.12em] uppercase text-slate-500">Payment</div>
                    <Row label="1-hour slot" value={formatGBux(SLOT_PRICE)} />
                    <Row label="Ball picker" value={ballPicker ? `+ ${formatFee(BALL_PICKER_FEE)} G-Bux` : 'Not added'} />
                    <div className="border-t border-slate-100 pt-3">
                        <Row label="Total" value={totalLabel} strong />
                    </div>
                    <Row label="Wallet balance" value={balanceKnown ? formatGBux(balance) : '—'} />
                    <button
                        type="button"
                        onClick={() => void handleConfirm()}
                        disabled={blocked || creating || checking}
                        className={cn(
                            'h-[52px] rounded-full text-base font-semibold inline-flex items-center justify-center gap-2 mt-1 transition-colors',
                            blocked || checking ? 'bg-gray-200 text-gray-500 cursor-not-allowed' : 'bg-primary text-white hover:bg-primary/90'
                        )}
                    >
                        {creating || checking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
                        {creating ? 'Booking…' : checking ? 'Checking…' : 'Confirm & pay with G-Bux'}
                    </button>
                    <p className={cn('text-[12.5px] text-center', blocked ? 'text-red-700' : 'text-slate-500')}>{blockedReason}</p>
                    {shortOfFunds && (
                        <Link to="/" className="text-center text-sm font-semibold text-teal-700 hover:text-teal-800">
                            Top up your wallet →
                        </Link>
                    )}
                </aside>
            </div>
        </div>
    );
};

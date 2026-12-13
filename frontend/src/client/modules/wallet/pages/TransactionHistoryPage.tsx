import { useEffect, useMemo, useState, type ComponentType } from 'react';
import { Bus, CalendarDays, Check, ChevronDown, Copy, PersonStanding, RotateCcw, Search, ArrowUpCircle, ArrowRightLeft, Receipt } from 'lucide-react';
type IconType = ComponentType<{ className?: string }>;
import { cn } from '@/lib/utils';
import { useWalletModuleStore } from '../store';
import {
    formatAmount,
    formatDayHeader,
    formatEventTime,
    formatFullTimestamp,
    formatMonthKey,
    matchesFilter,
    matchesSearch,
    monthKeyOf,
    toHistoryEvent,
    type HistoryEvent,
    type HistoryEventKind,
    type HistoryFilter,
    type HistoryStatus,
} from '../utils/historyEvents';
import { buildPadelSamples, SHOW_PADEL_SAMPLES } from '../utils/padelHistorySamples';

const PAGE_SIZE = 20;
const ALL_MONTHS = 'all';

const FILTERS: { key: HistoryFilter; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'padel', label: 'Padel' },
    { key: 'transport', label: 'Transport' },
    { key: 'topup', label: 'Top ups' },
    { key: 'refund', label: 'Refunds' },
];

/** Padel racket and ball, matching the design's padel icon. */
const PadelIcon: IconType = ({ className }) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
        <ellipse cx="10" cy="9" rx="6" ry="6.5" />
        <path d="M13.5 14l5 5.5" />
        <circle cx="19" cy="5.5" r="2" />
    </svg>
);

const ICON: Record<HistoryEventKind, { Icon: IconType; className: string }> = {
    padel_booking: { Icon: PadelIcon, className: 'bg-primary text-white' },
    padel_other: { Icon: PadelIcon, className: 'bg-primary text-white' },
    padel_ball_picker: { Icon: PersonStanding, className: 'bg-slate-100 text-primary' },
    padel_refund: { Icon: RotateCcw, className: 'bg-green-50 text-green-700' },
    padel_admin_refund: { Icon: RotateCcw, className: 'bg-amber-50 text-amber-700' },
    transport_booking: { Icon: Bus, className: 'bg-blue-50 text-blue-700' },
    transport_refund: { Icon: RotateCcw, className: 'bg-green-50 text-green-700' },
    topup: { Icon: ArrowUpCircle, className: 'bg-green-50 text-green-700' },
    transfer_sent: { Icon: ArrowRightLeft, className: 'bg-slate-100 text-primary' },
    transfer_received: { Icon: ArrowRightLeft, className: 'bg-green-50 text-green-700' },
    other: { Icon: Receipt, className: 'bg-slate-100 text-slate-600' },
};

const STATUS: Record<HistoryStatus, { label: string; className: string }> = {
    paid: { label: 'Paid', className: 'bg-slate-100 text-slate-600' },
    refunded: { label: 'Refunded', className: 'bg-accent/10 text-teal-800' },
    cancelled_by_admin: { label: 'Cancelled by admin', className: 'bg-amber-50 text-amber-800' },
    credited: { label: 'Credited', className: 'bg-green-50 text-green-700' },
    debited: { label: 'Debited', className: 'bg-slate-100 text-slate-600' },
};

const SummaryCard = ({ label, value, sub, tone }: { label: string; value: string; sub: string; tone?: 'green' }) => (
    <div className="flex-1 bg-white border border-slate-100 rounded-3xl shadow-sm px-5 py-4">
        <div className="text-[11px] font-extrabold tracking-[0.12em] uppercase text-slate-500">{label}</div>
        <div className={cn('text-2xl font-black mt-1.5', tone === 'green' ? 'text-green-700' : 'text-primary')}>{value}</div>
        <div className="text-xs text-slate-500 mt-0.5">{sub}</div>
    </div>
);

const CopyButton = ({ value }: { value: string }) => {
    const [copied, setCopied] = useState(false);
    return (
        <button
            type="button"
            onClick={(e) => {
                e.stopPropagation();
                void navigator.clipboard?.writeText(value).then(() => {
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 1500);
                });
            }}
            className="inline-flex items-center gap-1 text-slate-400 hover:text-slate-700"
            aria-label={`Copy ${value}`}
        >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
        </button>
    );
};

const EventRow = ({ event, currency, open, onToggle }: { event: HistoryEvent; currency: string; open: boolean; onToggle: () => void }) => {
    const { Icon, className } = ICON[event.kind];
    const status = STATUS[event.status];
    const credit = event.amount > 0;

    return (
        <div className={cn('rounded-[18px] border bg-white transition-colors', open ? 'border-slate-300' : 'border-slate-100')}>
            <button
                type="button"
                onClick={onToggle}
                aria-expanded={open}
                className="w-full flex items-center gap-3 sm:gap-4 p-3 sm:p-4 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 rounded-[18px]"
            >
                <span className={cn('w-10 h-10 sm:w-12 sm:h-12 rounded-2xl flex items-center justify-center shrink-0', className)}>
                    <Icon className="w-5 h-5 sm:w-[22px] sm:h-[22px]" />
                </span>
                <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-x-2 gap-y-0.5 flex-wrap">
                        <b className="text-sm sm:text-[15px] text-slate-900">{event.title}</b>
                        {(event.isPadel || event.isRefund) && (
                            <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-extrabold tracking-wider uppercase', status.className)}>
                                {status.label}
                            </span>
                        )}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 truncate">
                        {[event.description, event.referenceId].filter(Boolean).join(' · ')}
                    </div>
                    <div className="text-[11px] font-bold text-slate-400 tracking-wider mt-0.5">{formatEventTime(event.createdAt)}</div>
                </div>
                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                    <b className={cn('text-base sm:text-lg font-black whitespace-nowrap', credit ? 'text-green-600' : 'text-slate-900')}>
                        {credit ? '+' : '−'} <span className="hidden sm:inline text-[11px] text-slate-400">{currency}</span>
                        {formatAmount(event.amount)}
                    </b>
                    <ChevronDown className={cn('w-4 h-4 text-slate-400 transition-transform', open && 'rotate-180')} />
                </div>
            </button>

            {open && (
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 border-t border-slate-100 px-4 py-3.5 text-[13px]">
                    <div>
                        <dt className="text-slate-500">Date &amp; time</dt>
                        <dd className="font-semibold text-slate-900">{formatFullTimestamp(event.createdAt)}</dd>
                    </div>
                    <div>
                        <dt className="text-slate-500">Event</dt>
                        <dd className="font-semibold text-slate-900">
                            {event.title} <span className="font-normal text-slate-400">({event.rawType})</span>
                        </dd>
                    </div>
                    <div>
                        <dt className="text-slate-500">Status</dt>
                        <dd className="font-semibold text-slate-900">{status.label}</dd>
                    </div>
                    <div>
                        <dt className="text-slate-500">Balance after</dt>
                        <dd className="font-semibold text-slate-900">
                            {currency} {formatAmount(event.balanceAfter)}
                        </dd>
                    </div>
                    {event.referenceId && (
                        <div>
                            <dt className="text-slate-500">Reference</dt>
                            <dd className="font-semibold text-slate-900 flex items-center gap-1.5 break-all">
                                {event.referenceId} <CopyButton value={event.referenceId} />
                            </dd>
                        </div>
                    )}
                    <div>
                        <dt className="text-slate-500">Transaction ID</dt>
                        <dd className="font-mono text-xs text-slate-700 flex items-center gap-1.5 break-all">
                            {event.id} <CopyButton value={event.id} />
                        </dd>
                    </div>
                    <p className="sm:col-span-2 text-xs text-slate-500 pt-1">
                        Quote the transaction ID and time above if you need to raise a booking or refund dispute.
                    </p>
                </dl>
            )}
        </div>
    );
};

export const TransactionHistoryPage = () => {
    const { transactions, fetchHistory, isDataLoading, dataError, currency } = useWalletModuleStore();
    const [filter, setFilter] = useState<HistoryFilter>('all');
    const [search, setSearch] = useState('');
    const [month, setMonth] = useState<string>(ALL_MONTHS);
    const [visible, setVisible] = useState(PAGE_SIZE);
    const [openId, setOpenId] = useState<string | null>(null);

    useEffect(() => {
        void fetchHistory();
    }, [fetchHistory]);

    const events = useMemo(() => {
        const raw = SHOW_PADEL_SAMPLES ? [...transactions, ...buildPadelSamples()] : transactions;
        return raw
            .map(toHistoryEvent)
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }, [transactions]);

    const months = useMemo(() => Array.from(new Set(events.map(monthKeyOf))), [events]);
    const inMonth = useMemo(
        () => (month === ALL_MONTHS ? events : events.filter((e) => monthKeyOf(e) === month)),
        [events, month]
    );

    const summary = useMemo(() => {
        const padelOut = inMonth.filter((e) => e.isPadel && e.amount < 0);
        const refunds = inMonth.filter((e) => e.isRefund);
        const topups = inMonth.filter((e) => e.kind === 'topup');
        const sum = (list: HistoryEvent[]) => list.reduce((s, e) => s + Math.abs(e.amount), 0);
        const bookings = padelOut.filter((e) => e.kind === 'padel_booking').length;
        const pickers = padelOut.filter((e) => e.kind === 'padel_ball_picker').length;
        return {
            padel: sum(padelOut),
            padelSub: `${bookings} booking${bookings === 1 ? '' : 's'}${pickers ? ` + ${pickers} ball picker fee${pickers === 1 ? '' : 's'}` : ''}`,
            refunded: sum(refunds),
            refundSub: `${refunds.length} refund${refunds.length === 1 ? '' : 's'}`,
            topup: sum(topups),
            topupSub: `${topups.length} top up${topups.length === 1 ? '' : 's'}`,
        };
    }, [inMonth]);

    const filtered = useMemo(
        () => inMonth.filter((e) => matchesFilter(e, filter) && matchesSearch(e, search)),
        [inMonth, filter, search]
    );

    const groups = useMemo(() => {
        const out: { dayKey: string; items: HistoryEvent[] }[] = [];
        filtered.slice(0, visible).forEach((e) => {
            const last = out[out.length - 1];
            if (last && last.dayKey === e.dayKey) last.items.push(e);
            else out.push({ dayKey: e.dayKey, items: [e] });
        });
        return out;
    }, [filtered, visible]);

    const resetPaging = () => {
        setVisible(PAGE_SIZE);
        setOpenId(null);
    };

    return (
        <div className="max-w-5xl mx-auto w-full flex flex-col gap-6 pb-20">
            <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
                <h1 className="border-l-4 border-accent pl-4 text-2xl md:text-[26px] font-black uppercase tracking-tighter text-primary leading-tight">
                    Transaction history
                </h1>
                <label className="relative h-[42px] w-full sm:w-56 border border-slate-200 rounded-xl bg-white flex items-center gap-2 px-3.5 text-sm font-medium text-slate-900">
                    <CalendarDays className="w-4 h-4 text-slate-500 shrink-0" />
                    <select
                        value={month}
                        onChange={(e) => {
                            setMonth(e.target.value);
                            resetPaging();
                        }}
                        className="appearance-none bg-transparent flex-1 outline-none cursor-pointer"
                        aria-label="Month"
                    >
                        <option value={ALL_MONTHS}>All months</option>
                        {months.map((m) => (
                            <option key={m} value={m}>
                                {formatMonthKey(m)}
                            </option>
                        ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-500 shrink-0 pointer-events-none" />
                </label>
            </div>

            <div className="flex flex-col sm:flex-row gap-4">
                <SummaryCard label="Spent on padel" value={`${summary.padel.toLocaleString('en-US')} ${currency}`} sub={summary.padelSub} />
                <SummaryCard label="Refunded" value={`${summary.refunded.toLocaleString('en-US')} ${currency}`} sub={summary.refundSub} tone="green" />
                <SummaryCard label="Topped up" value={`${summary.topup.toLocaleString('en-US')} ${currency}`} sub={summary.topupSub} />
            </div>

            <div className="flex flex-col md:flex-row md:justify-between md:items-center gap-3">
                <div className="flex gap-2 overflow-x-auto -mx-1 px-1 pb-1" role="tablist" aria-label="Filter transactions">
                    {FILTERS.map((f) => (
                        <button
                            key={f.key}
                            type="button"
                            role="tab"
                            aria-selected={filter === f.key}
                            onClick={() => {
                                setFilter(f.key);
                                resetPaging();
                            }}
                            className={cn(
                                'h-9 px-4 rounded-full text-[13px] font-semibold whitespace-nowrap border transition-colors',
                                filter === f.key
                                    ? 'bg-primary text-white border-primary'
                                    : 'bg-white text-slate-900 border-slate-200 hover:bg-slate-50'
                            )}
                        >
                            {f.label}
                        </button>
                    ))}
                </div>
                <label className="h-[42px] w-full md:w-72 border border-slate-200 rounded-xl bg-white flex items-center gap-2 px-3.5">
                    <input
                        type="search"
                        value={search}
                        onChange={(e) => {
                            setSearch(e.target.value);
                            resetPaging();
                        }}
                        placeholder="Search transactions"
                        className="flex-1 bg-transparent outline-none text-sm placeholder:text-slate-400"
                    />
                    <Search className="w-4 h-4 text-slate-400 shrink-0" />
                </label>
            </div>

            {dataError && (
                <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800 flex justify-between items-center gap-4">
                    <span>{dataError}</span>
                    <button type="button" onClick={() => void fetchHistory()} className="font-semibold underline">
                        Try again
                    </button>
                </div>
            )}

            <div className="bg-white border border-slate-100 rounded-3xl shadow-sm px-4 sm:px-6 pt-3 pb-6 flex flex-col gap-5">
                {isDataLoading && events.length === 0 ? (
                    <div className="flex flex-col gap-2.5 pt-3">
                        {[0, 1, 2, 3].map((i) => (
                            <div key={i} className="h-20 rounded-[18px] bg-slate-100 animate-pulse" />
                        ))}
                    </div>
                ) : groups.length === 0 ? (
                    <p className="py-12 text-center text-sm text-slate-500">
                        {events.length === 0 ? 'No transactions yet.' : 'No transactions match these filters.'}
                    </p>
                ) : (
                    groups.map((g) => (
                        <section key={g.dayKey}>
                            <div className="flex items-center gap-2.5 py-2.5 border-b border-slate-100 mb-3">
                                <span className="w-1 h-4 rounded-full bg-accent" />
                                <h2 className="text-xs font-black tracking-[0.2em] text-primary/60 uppercase">{formatDayHeader(g.dayKey)}</h2>
                            </div>
                            <div className="flex flex-col gap-2.5">
                                {g.items.map((e) => (
                                    <EventRow
                                        key={e.id}
                                        event={e}
                                        currency={currency}
                                        open={openId === e.id}
                                        onToggle={() => setOpenId(openId === e.id ? null : e.id)}
                                    />
                                ))}
                            </div>
                        </section>
                    ))
                )}

                {filtered.length > visible && (
                    <div className="text-center">
                        <button
                            type="button"
                            onClick={() => setVisible((v) => v + PAGE_SIZE)}
                            className="h-11 px-6 rounded-full border border-slate-200 bg-white text-sm font-semibold hover:bg-slate-50"
                        >
                            Load more
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
};

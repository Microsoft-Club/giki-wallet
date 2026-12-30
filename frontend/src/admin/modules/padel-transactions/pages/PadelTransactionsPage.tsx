import { useCallback, useEffect, useMemo, useState } from 'react';
import { addDays, endOfMonth, format, startOfMonth } from 'date-fns';
import { Download, Loader2, Search } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { PageHeader, PaginationControl, getWeekStart } from '../../../shared';
import { USE_PADEL_TXNS_MOCK, getAllPadelTransactions, getPadelTransactions } from '../service';
import type { PadelTransaction, PadelTransactionsResponse, PadelTxnType } from '../types';

const PAGE_SIZE = 20;
const ymd = (d: Date) => format(d, 'yyyy-MM-dd');
const gbux = (v: string | number) => `${Math.abs(Number(v)).toLocaleString('en-US', { maximumFractionDigits: 2 })} G-Bux`;

type Preset = 'today' | 'week' | 'month' | 'all' | 'custom';
const ALL_TIME_START = '2020-01-01';

const rangeFor = (p: Exclude<Preset, 'custom'>): { start: string; end: string } => {
    const today = new Date();
    switch (p) {
        case 'today':
            return { start: ymd(today), end: ymd(today) };
        case 'week': {
            const ws = getWeekStart(today);
            return { start: ymd(ws), end: ymd(addDays(ws, 6)) };
        }
        case 'month':
            return { start: ymd(startOfMonth(today)), end: ymd(endOfMonth(today)) };
        case 'all':
            return { start: ALL_TIME_START, end: ymd(today) };
    }
};

const PRESETS: { key: Exclude<Preset, 'custom'>; label: string }[] = [
    { key: 'today', label: 'Today' },
    { key: 'week', label: 'This week' },
    { key: 'month', label: 'This month' },
    { key: 'all', label: 'All time' },
];

const TYPE_LABEL: Record<PadelTxnType, string> = { BOOKING: 'Booking', BALL_PICKER: 'Ball picker', REFUND: 'Refund' };
const TYPE_CHIP: Record<PadelTxnType, string> = {
    BOOKING: 'bg-primary text-white',
    BALL_PICKER: 'bg-accent/10 text-teal-800',
    REFUND: 'bg-amber-50 text-amber-800',
};

const formatRange = (start: string, end: string) => {
    if (start === ALL_TIME_START) return 'All time';
    const s = new Date(`${start}T12:00:00`);
    const e = new Date(`${end}T12:00:00`);
    return start === end ? format(s, 'd MMM yyyy') : `${format(s, 'd MMM')} – ${format(e, 'd MMM yyyy')}`;
};

const csvCell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

const downloadCsv = (rows: PadelTransaction[], start: string, end: string) => {
    const header = ['ID', 'Date & time', 'Student', 'Email', 'Reference', 'Slot date', 'Slot time', 'Type', 'Amount (G-Bux)', 'Status', 'Cancelled by'];
    const lines = rows.map((t) =>
        [
            t.id,
            format(new Date(t.created_at), 'yyyy-MM-dd HH:mm:ss'),
            t.user_name,
            t.user_email,
            t.reference,
            t.slot_date,
            t.start_time,
            TYPE_LABEL[t.type],
            Number(t.amount).toFixed(2),
            t.status === 'PAID' ? 'Paid' : 'Refunded',
            t.cancelled_by ?? '',
        ]
            .map(csvCell)
            .join(',')
    );
    const blob = new Blob([[header.join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `padel-transactions_${start}_to_${end}.csv`;
    a.click();
    URL.revokeObjectURL(url);
};

const SummaryCard = ({ label, value, sub, dark, tone }: { label: string; value: string; sub: string; dark?: boolean; tone?: 'red' }) => (
    <div className={cn('rounded-xl border px-5 py-[18px] min-w-[170px]', dark ? 'flex-[2] bg-gray-900 border-gray-900' : 'flex-1 bg-white border-gray-200')}>
        <div className={cn('text-[13px] font-semibold', dark ? 'text-gray-400' : 'text-gray-600')}>{label}</div>
        <div className={cn('font-extrabold mt-1 whitespace-nowrap', dark ? 'text-[28px] sm:text-[32px] text-white' : 'text-2xl text-gray-900', tone === 'red' && 'text-red-700')}>
            {value}
        </div>
        <div className={cn('text-xs mt-0.5', dark ? 'text-gray-400' : 'text-gray-600')}>{sub}</div>
    </div>
);

export const PadelTransactionsPage = () => {
    const [preset, setPreset] = useState<Preset>('week');
    const [range, setRange] = useState(() => rangeFor('week'));
    const [draft, setDraft] = useState(range);
    const [type, setType] = useState<PadelTxnType | ''>('');
    const [search, setSearch] = useState('');
    const debouncedSearch = useDebounce(search, 400);
    const [page, setPage] = useState(1);

    const [res, setRes] = useState<PadelTransactionsResponse | null>(null);
    const [loading, setLoading] = useState(false);
    const [exporting, setExporting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            setRes(
                await getPadelTransactions({
                    startDate: range.start,
                    endDate: range.end,
                    page,
                    pageSize: PAGE_SIZE,
                    type: type || undefined,
                    search: debouncedSearch,
                })
            );
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Failed to load transactions');
        } finally {
            setLoading(false);
        }
    }, [range, page, type, debouncedSearch]);

    useEffect(() => {
        void load();
    }, [load]);

    // Any filter change goes back to page 1.
    useEffect(() => {
        setPage(1);
    }, [range, type, debouncedSearch]);

    const choosePreset = (p: Exclude<Preset, 'custom'>) => {
        const r = rangeFor(p);
        setPreset(p);
        setRange(r);
        setDraft(r);
    };

    const draftInvalid = !draft.start || !draft.end || draft.start > draft.end;
    const applyCustom = () => {
        if (draftInvalid) return;
        setPreset('custom');
        setRange({ ...draft });
    };

    const handleExport = async () => {
        setExporting(true);
        try {
            const rows = await getAllPadelTransactions({
                startDate: range.start,
                endDate: range.end,
                type: type || undefined,
                search: debouncedSearch,
            });
            if (rows.length === 0) {
                toast.info('Nothing to export for these filters.');
                return;
            }
            downloadCsv(rows, range.start, range.end);
        } catch (e) {
            toast.error(e instanceof Error ? e.message : 'Export failed');
        } finally {
            setExporting(false);
        }
    };

    const summary = res?.summary;
    const total = res?.total_count ?? 0;
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const rangeLabel = useMemo(() => formatRange(range.start, range.end), [range]);
    const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
    const to = Math.min(page * PAGE_SIZE, total);

    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                title="Padel Transactions"
                description="Every padel payment and refund, with cash collected for the period."
                action={
                    <button
                        type="button"
                        onClick={() => void handleExport()}
                        disabled={exporting}
                        className="h-10 px-4 rounded-lg border border-gray-200 bg-white text-sm font-medium text-gray-800 inline-flex items-center gap-2 hover:bg-gray-50 disabled:opacity-60"
                    >
                        {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                        Export CSV
                    </button>
                }
            />

            {USE_PADEL_TXNS_MOCK && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-[13px] text-amber-900">
                    Showing demo data until the padel transactions API is connected. Demo ball picker fee: 100 G-Bux.
                </div>
            )}

            <div className="bg-white border border-gray-200 rounded-xl px-4 py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                <div className="flex gap-1 bg-gray-100 p-1 rounded-[10px] overflow-x-auto self-start max-w-full">
                    {PRESETS.map((p) => (
                        <button
                            key={p.key}
                            type="button"
                            onClick={() => choosePreset(p.key)}
                            className={cn(
                                'h-[34px] px-3.5 rounded-lg text-sm whitespace-nowrap border',
                                preset === p.key ? 'bg-white border-gray-200 font-bold text-gray-900' : 'border-transparent text-gray-600 hover:text-gray-900'
                            )}
                        >
                            {p.label}
                        </button>
                    ))}
                </div>
                <form
                    className="flex flex-wrap gap-2.5 items-center text-[13px] text-gray-600"
                    onSubmit={(e) => {
                        e.preventDefault();
                        applyCustom();
                    }}
                >
                    <label className="flex items-center gap-2">
                        From
                        <input
                            type="date"
                            value={draft.start === ALL_TIME_START ? '' : draft.start}
                            max={draft.end || undefined}
                            onChange={(e) => setDraft((d) => ({ ...d, start: e.target.value }))}
                            className="h-[38px] rounded-lg border border-gray-200 px-3 text-sm text-gray-900"
                        />
                    </label>
                    <label className="flex items-center gap-2">
                        To
                        <input
                            type="date"
                            value={draft.end}
                            min={draft.start === ALL_TIME_START ? undefined : draft.start || undefined}
                            onChange={(e) => setDraft((d) => ({ ...d, end: e.target.value }))}
                            className="h-[38px] rounded-lg border border-gray-200 px-3 text-sm text-gray-900"
                        />
                    </label>
                    <button
                        type="submit"
                        disabled={draftInvalid}
                        className="h-[38px] px-4 rounded-lg bg-primary text-white text-sm font-semibold disabled:opacity-50"
                    >
                        Apply
                    </button>
                </form>
            </div>

            <div className="flex flex-wrap gap-3.5">
                <SummaryCard
                    dark
                    label="Total cash collected"
                    value={summary ? gbux(summary.total_collected) : '—'}
                    sub={`${rangeLabel} · after refunds`}
                />
                <SummaryCard
                    label="Slot bookings"
                    value={summary ? String(summary.bookings.count) : '—'}
                    sub={summary ? gbux(summary.bookings.amount) : ''}
                />
                <SummaryCard
                    label="Ball picker fees"
                    value={summary ? String(summary.ball_picker.count) : '—'}
                    sub={summary ? gbux(summary.ball_picker.amount) : ''}
                />
                <SummaryCard
                    label="Refunds"
                    tone="red"
                    value={summary ? String(summary.refunds.count) : '—'}
                    sub={summary ? `−${gbux(summary.refunds.amount)}` : ''}
                />
            </div>

            {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 flex justify-between items-center gap-4">
                    <span>{error}</span>
                    <button type="button" onClick={() => void load()} className="font-semibold underline">
                        Try again
                    </button>
                </div>
            )}

            <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2.5 px-4 py-3.5 border-b border-gray-200">
                    <b className="flex items-center gap-2">
                        All payments
                        {loading && <Loader2 className="w-4 h-4 animate-spin text-gray-400" />}
                    </b>
                    <div className="flex gap-2">
                        <select
                            value={type}
                            onChange={(e) => setType(e.target.value as PadelTxnType | '')}
                            className="h-9 rounded-lg border border-gray-200 px-3 text-sm bg-white"
                            aria-label="Type"
                        >
                            <option value="">All types</option>
                            <option value="BOOKING">Bookings</option>
                            <option value="BALL_PICKER">Ball picker</option>
                            <option value="REFUND">Refunds</option>
                        </select>
                        <label className="h-9 w-full sm:w-60 rounded-lg border border-gray-200 flex items-center gap-2 px-3">
                            <input
                                type="search"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder="Search name, email or ref"
                                className="flex-1 min-w-0 bg-transparent outline-none text-sm placeholder:text-gray-400"
                            />
                            <Search className="w-4 h-4 text-gray-400 shrink-0" />
                        </label>
                    </div>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full text-sm border-collapse">
                        <thead>
                            <tr>
                                {['ID', 'Date & time', 'Student', 'Slot', 'Type', 'Amount', 'Status'].map((h) => (
                                    <th
                                        key={h}
                                        className={cn(
                                            'bg-gray-50 text-[13px] font-semibold text-gray-700 px-4 py-3 border-b border-gray-200 whitespace-nowrap',
                                            h === 'Amount' ? 'text-right' : 'text-left'
                                        )}
                                    >
                                        {h}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody className={cn(loading && res && 'opacity-60')}>
                            {!res && loading ? (
                                <tr>
                                    <td colSpan={7} className="px-4 py-16 text-center text-gray-500">
                                        <Loader2 className="w-4 h-4 animate-spin inline mr-2" />
                                        Loading transactions…
                                    </td>
                                </tr>
                            ) : res && res.data.length === 0 ? (
                                <tr>
                                    <td colSpan={7} className="px-4 py-16 text-center text-gray-500">
                                        No padel transactions for these filters.
                                    </td>
                                </tr>
                            ) : (
                                res?.data.map((t) => {
                                    const refund = t.type === 'REFUND';
                                    return (
                                        <tr key={t.id} className="border-b border-gray-100 last:border-b-0">
                                            <td className="px-4 py-3 whitespace-nowrap text-gray-600 font-medium">
                                                {t.id}
                                                <div className="text-xs text-gray-400">{t.reference}</div>
                                            </td>
                                            <td className="px-4 py-3 whitespace-nowrap">{format(new Date(t.created_at), 'd MMM yyyy, HH:mm')}</td>
                                            <td className="px-4 py-3 whitespace-nowrap">
                                                <b>{t.user_name}</b>
                                                <div className="text-xs text-gray-500">{t.user_email}</div>
                                            </td>
                                            <td className="px-4 py-3 whitespace-nowrap">
                                                {format(new Date(`${t.slot_date}T12:00:00`), 'EEE d MMM')} · {t.start_time}
                                            </td>
                                            <td className="px-4 py-3 whitespace-nowrap">
                                                <span className={cn('inline-flex rounded-full px-2.5 py-1 text-xs font-bold', TYPE_CHIP[t.type])}>
                                                    {TYPE_LABEL[t.type]}
                                                </span>
                                                {refund && t.cancelled_by === 'ADMIN' && <div className="text-[11px] text-gray-500 mt-1">Cancelled by admin</div>}
                                            </td>
                                            <td className={cn('px-4 py-3 whitespace-nowrap text-right font-bold', refund ? 'text-red-700' : 'text-gray-900')}>
                                                {refund ? '−' : ''}
                                                {gbux(t.amount)}
                                            </td>
                                            <td className="px-4 py-3 whitespace-nowrap">
                                                <span
                                                    className={cn(
                                                        'inline-flex rounded-full px-2.5 py-1 text-xs font-bold',
                                                        t.status === 'PAID' ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-600'
                                                    )}
                                                >
                                                    {t.status === 'PAID' ? 'Paid' : 'Refunded'}
                                                </span>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>

                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 px-4 py-3 text-[13px] text-gray-600 border-t border-gray-100">
                    <span>
                        Showing {from}–{to} of {total.toLocaleString('en-US')}
                    </span>
                    {totalPages > 1 && <PaginationControl currentPage={page} totalPages={totalPages} onPageChange={setPage} />}
                </div>
            </div>
        </div>
    );
};

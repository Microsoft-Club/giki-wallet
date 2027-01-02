import { useCallback, useEffect, useMemo, useState } from 'react';
import { addDays, format, isSameDay } from 'date-fns';
import { Loader2, PersonStanding, RefreshCw } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Modal } from '@/shared/components/ui/Modal';
import { PageHeader, WeekSelector, formatWeekRange, getCurrentWeek, getWeekStart } from '../../../shared';
import { USE_PADEL_SLOTS_MOCK, getAdminWeeklySlots } from '../service';
import type { AdminSlot, AdminWeeklySlotsResponse } from '../types';

const hhmm = (t: string) => t.slice(0, 5);
const slotStart = (s: AdminSlot) => new Date(`${s.slot_date}T${hhmm(s.start_time)}:00`);
const money = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })} G-Bux`;

const StatCard = ({ label, value, sub }: { label: string; value: string; sub: string }) => (
    <div className="flex-1 min-w-[160px] bg-white border border-gray-200 rounded-xl px-[18px] py-4">
        <div className="text-[13px] text-gray-600">{label}</div>
        <div className="text-xl sm:text-2xl font-bold mt-1 text-gray-900 whitespace-nowrap">{value}</div>
        <div className="text-xs text-gray-500 mt-0.5">{sub}</div>
    </div>
);

const Legend = () => (
    <div className="flex flex-wrap gap-x-[18px] gap-y-2 text-xs text-gray-600 mt-3.5">
        <span className="flex gap-1.5 items-center">
            <span className="w-3 h-3 rounded-[3px] bg-primary/10" />
            Booked
        </span>
        <span className="flex gap-1.5 items-center">
            <span className="w-3 h-3 rounded-[3px] border border-dashed border-slate-400" />
            Free
        </span>
        <span className="flex gap-1.5 items-center">
            <span className="w-3 h-3 rounded-[3px] bg-gray-100" />
            Past
        </span>
        <span className="flex gap-1.5 items-center">
            <PersonStanding className="w-3.5 h-3.5 text-teal-700" />
            Ball picker added
        </span>
        <span>Click a booking to see its details.</span>
    </div>
);

const DetailRow = ({ label, value }: { label: string; value: React.ReactNode }) => (
    <div>
        <div className="text-xs text-gray-500">{label}</div>
        <div className="text-[15px] font-semibold text-gray-900 break-words">{value}</div>
    </div>
);

export const PadelSlotsPage = () => {
    const [currentWeek, setCurrentWeek] = useState(getCurrentWeek());
    const weekStart = useMemo(() => getWeekStart(currentWeek), [currentWeek]);
    const weekRange = useMemo(() => formatWeekRange(currentWeek), [currentWeek]);
    const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart]);

    const [data, setData] = useState<AdminWeeklySlotsResponse | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [selected, setSelected] = useState<AdminSlot | null>(null);
    const [now, setNow] = useState(() => new Date());

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            setData(await getAdminWeeklySlots(weekStart));
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Failed to load slots');
        } finally {
            setLoading(false);
            setNow(new Date());
        }
    }, [weekStart]);

    useEffect(() => {
        void load();
    }, [load]);

    // slot lookup: "yyyy-MM-dd|HH:mm" -> slots (more than one if several courts share a time)
    const { hours, byCell } = useMemo(() => {
        const map = new Map<string, AdminSlot[]>();
        const hourSet = new Set<string>();
        (data?.slots ?? []).forEach((s) => {
            const key = `${s.slot_date}|${hhmm(s.start_time)}`;
            hourSet.add(hhmm(s.start_time));
            map.set(key, [...(map.get(key) ?? []), s]);
        });
        return { hours: Array.from(hourSet).sort(), byCell: map };
    }, [data]);

    const stats = useMemo(() => {
        const booked = (data?.slots ?? []).filter((s) => s.booking);
        const collected = booked.reduce((sum, s) => sum + (Number(s.booking?.payment) || 0), 0);
        const pickers = booked.filter((s) => s.booking?.ball_picker).length;
        const total = data?.summary.total ?? 0;
        return {
            booked: data?.summary.booked ?? booked.length,
            total,
            utilisation: total ? Math.round(((data?.summary.booked ?? booked.length) / total) * 100) : 0,
            pickers,
            collected,
        };
    }, [data]);

    const sel = selected?.booking;

    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                title="Padel Slots"
                description="Who booked what across the week."
                action={
                    <button
                        type="button"
                        onClick={() => void load()}
                        className="h-10 px-4 rounded-lg border border-gray-200 bg-white text-sm font-medium text-gray-700 inline-flex items-center gap-2 hover:bg-gray-50"
                    >
                        <RefreshCw className={cn('w-4 h-4', loading && 'animate-spin')} />
                        Refresh
                    </button>
                }
            />

            {USE_PADEL_SLOTS_MOCK && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-[13px] text-amber-900">
                    Showing demo data until the padel slots API is connected.
                </div>
            )}

            <WeekSelector currentWeek={currentWeek} onWeekChange={setCurrentWeek} weekRange={weekRange} />

            <div className="flex flex-wrap gap-3.5">
                <StatCard label="Booked slots" value={`${stats.booked} / ${stats.total}`} sub="this week" />
                <StatCard label="Utilisation" value={`${stats.utilisation}%`} sub="of open hours" />
                <StatCard label="Ball pickers" value={String(stats.pickers)} sub="add-ons booked" />
                <StatCard label="Collected" value={money(stats.collected)} sub="from bookings this week" />
            </div>

            {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 flex justify-between items-center gap-4">
                    <span>{error}</span>
                    <button type="button" onClick={() => void load()} className="font-semibold underline">
                        Try again
                    </button>
                </div>
            )}

            <div className="bg-white border border-gray-200 rounded-xl p-4">
                {loading && !data ? (
                    <div className="h-72 flex items-center justify-center text-gray-500 gap-2 text-sm">
                        <Loader2 className="w-4 h-4 animate-spin" /> Loading slots…
                    </div>
                ) : hours.length === 0 ? (
                    <p className="h-40 flex items-center justify-center text-sm text-gray-500">No slots set up for this week.</p>
                ) : (
                    <div className="overflow-x-auto">
                        <div className="min-w-[860px] flex flex-col gap-[5px]">
                            <div className="grid grid-cols-[60px_repeat(7,minmax(0,1fr))] gap-[5px]">
                                <div />
                                {days.map((d) => {
                                    const today = isSameDay(d, now);
                                    return (
                                        <div
                                            key={d.toISOString()}
                                            className={cn('text-center py-1.5 rounded-[10px]', today && 'bg-primary text-white')}
                                        >
                                            <div className="text-[11px] font-semibold">{today ? 'Today' : format(d, 'EEE')}</div>
                                            <div className="text-[17px] font-extrabold">{format(d, 'd')}</div>
                                        </div>
                                    );
                                })}
                            </div>

                            {hours.map((h) => (
                                <div key={h} className="grid grid-cols-[60px_repeat(7,minmax(0,1fr))] gap-[5px]">
                                    <div className="text-xs font-semibold text-slate-600 flex items-center">{h}</div>
                                    {days.map((d) => {
                                        const key = `${format(d, 'yyyy-MM-dd')}|${h}`;
                                        const cell = byCell.get(key) ?? [];
                                        if (cell.length === 0) {
                                            return <div key={key} className="h-[50px] rounded-[10px] bg-gray-50" aria-label="No slot" />;
                                        }
                                        return (
                                            <div key={key} className="flex flex-col gap-[3px]">
                                                {cell.map((s) => {
                                                    const past = slotStart(s).getTime() < now.getTime();
                                                    const height = cell.length > 1 ? 'h-[24px]' : 'h-[50px]';
                                                    if (!s.booking) {
                                                        return (
                                                            <div
                                                                key={s.slot_id}
                                                                className={cn(
                                                                    height,
                                                                    'rounded-[10px] flex items-center justify-center text-[11px]',
                                                                    past ? 'bg-gray-100 text-gray-400' : 'border border-dashed border-slate-300 text-slate-500'
                                                                )}
                                                            >
                                                                {past ? '—' : 'Free'}
                                                            </div>
                                                        );
                                                    }
                                                    return (
                                                        <button
                                                            key={s.slot_id}
                                                            type="button"
                                                            onClick={() => setSelected(s)}
                                                            title={`${s.booking.user_name} · ${s.booking.user_email}`}
                                                            className={cn(
                                                                height,
                                                                'rounded-[10px] px-2 py-1 text-left flex flex-col justify-center text-[11px] leading-tight border-[1.5px] border-transparent transition-colors',
                                                                'bg-primary/[0.06] hover:border-primary focus:outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-accent/40',
                                                                past && 'opacity-60',
                                                                selected?.slot_id === s.slot_id && 'border-primary'
                                                            )}
                                                        >
                                                            <b className="text-xs truncate">{s.booking.user_name}</b>
                                                            {cell.length === 1 && (
                                                                <span className="text-slate-600 flex gap-1 items-center min-w-0">
                                                                    <span className="truncate">{s.booking.user_email.split('@')[0]}</span>
                                                                    {s.booking.ball_picker && (
                                                                        <PersonStanding className="w-3 h-3 text-teal-700 shrink-0" aria-label="Ball picker" />
                                                                    )}
                                                                </span>
                                                            )}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        );
                                    })}
                                </div>
                            ))}
                        </div>
                    </div>
                )}
                <Legend />
            </div>

            <Modal isOpen={!!selected && !!sel} onClose={() => setSelected(null)} title="Booking details" size="lg">
                {selected && sel && (
                    <div className="flex flex-col gap-4">
                        <div className="grid grid-cols-2 gap-3 bg-gray-50 border border-gray-100 rounded-xl px-4 py-3.5">
                            <DetailRow label="Student" value={sel.user_name} />
                            <DetailRow label="Email" value={<span className="break-all">{sel.user_email}</span>} />
                            <DetailRow
                                label="Slot"
                                value={`${format(slotStart(selected), 'EEE d MMM')}, ${hhmm(selected.start_time)} – ${hhmm(selected.end_time)}`}
                            />
                            <DetailRow label="Paid" value={money(Number(sel.payment) || 0)} />
                            <DetailRow label="Ball picker" value={sel.ball_picker ? 'Added' : 'No'} />
                            <DetailRow label="Society" value={sel.society_name || '—'} />
                            <DetailRow label="Booked at" value={format(new Date(sel.booked_at), 'd MMM yyyy, hh:mm a')} />
                            <DetailRow label="Booking ID" value={<span className="font-mono text-xs">{sel.booking_id}</span>} />
                        </div>
                    </div>
                )}
            </Modal>
        </div>
    );
};

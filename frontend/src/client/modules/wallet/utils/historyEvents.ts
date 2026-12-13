import { formatInTimeZone } from 'date-fns-tz';
import type { ApiTransaction } from '../api';

/**
 * Turns raw wallet ledger entries (GET /wallet/history) into history events
 * with a category, a clear event label and a status, for the full-page
 * Transaction history (issue #11).
 *
 * Padel ledger types are not emitted by the backend yet. The UI expects:
 *   PADEL_BOOKING        slot payment               (debit)
 *   PADEL_BALL_PICKER    ball picker add-on         (debit)
 *   PADEL_REFUND         user cancelled 3h+ before  (credit)
 *   PADEL_ADMIN_REFUND   cancelled by admin         (credit)
 * Any other type starting with PADEL_ is still filed under Padel.
 */

export const GIKI_TIMEZONE = 'Asia/Karachi';

export type HistoryCategory = 'padel' | 'transport' | 'topup' | 'refund' | 'transfer' | 'other';
export type HistoryFilter = 'all' | 'padel' | 'transport' | 'topup' | 'refund';

export type HistoryEventKind =
    | 'padel_booking'
    | 'padel_ball_picker'
    | 'padel_refund'
    | 'padel_admin_refund'
    | 'padel_other'
    | 'transport_booking'
    | 'transport_refund'
    | 'topup'
    | 'transfer_sent'
    | 'transfer_received'
    | 'other';

export type HistoryStatus = 'paid' | 'refunded' | 'cancelled_by_admin' | 'credited' | 'debited';

export interface HistoryEvent {
    id: string;
    kind: HistoryEventKind;
    category: HistoryCategory;
    /** Padel refunds and transport refunds also match the Refunds filter. */
    isRefund: boolean;
    isPadel: boolean;
    title: string;
    description: string;
    amount: number; // signed: negative = money out
    balanceAfter: number;
    referenceId: string;
    rawType: string;
    createdAt: string; // ISO
    dayKey: string; // yyyy-MM-dd in GIKI time
    status: HistoryStatus;
}

const KIND_BY_TYPE: Record<string, HistoryEventKind> = {
    PADEL_BOOKING: 'padel_booking',
    PADEL_BALL_PICKER: 'padel_ball_picker',
    PADEL_REFUND: 'padel_refund',
    PADEL_ADMIN_REFUND: 'padel_admin_refund',
    TRANSPORT_BOOKING: 'transport_booking',
    REFUND: 'transport_refund',
    JAZZCASH_DEPOSIT: 'topup',
    TRANSFER: 'transfer_sent',
    TRANSFER_RECEIVED: 'transfer_received',
};

const TITLE: Record<HistoryEventKind, string> = {
    padel_booking: 'Padel booking',
    padel_ball_picker: 'Ball picker add-on',
    padel_refund: 'Padel refund',
    padel_admin_refund: 'Padel refund',
    padel_other: 'Padel',
    transport_booking: 'Transport ticket',
    transport_refund: 'Refund',
    topup: 'Top up',
    transfer_sent: 'Money sent',
    transfer_received: 'Money received',
    other: 'Wallet transaction',
};

const kindOf = (type: string): HistoryEventKind => {
    const t = type.toUpperCase();
    if (KIND_BY_TYPE[t]) return KIND_BY_TYPE[t];
    if (t.startsWith('PADEL_') || t.startsWith('PADDLE_')) return 'padel_other';
    return 'other';
};

const categoryOf = (kind: HistoryEventKind): HistoryCategory => {
    if (kind.startsWith('padel_')) return 'padel';
    if (kind === 'transport_booking') return 'transport';
    if (kind === 'transport_refund') return 'refund';
    if (kind === 'topup') return 'topup';
    if (kind === 'transfer_sent' || kind === 'transfer_received') return 'transfer';
    return 'other';
};

const statusOf = (kind: HistoryEventKind, amount: number): HistoryStatus => {
    if (kind === 'padel_admin_refund') return 'cancelled_by_admin';
    if (kind === 'padel_refund' || kind === 'transport_refund') return 'refunded';
    if (kind === 'padel_booking' || kind === 'padel_ball_picker' || kind === 'transport_booking') return 'paid';
    return amount < 0 ? 'debited' : 'credited';
};

export const toHistoryEvent = (t: ApiTransaction): HistoryEvent => {
    const kind = kindOf(t.type);
    const category = categoryOf(kind);
    return {
        id: t.id,
        kind,
        category,
        isRefund: kind === 'padel_refund' || kind === 'padel_admin_refund' || kind === 'transport_refund',
        isPadel: category === 'padel',
        title: TITLE[kind],
        description: t.description,
        amount: t.amount,
        balanceAfter: t.balance_after,
        referenceId: t.reference_id,
        rawType: t.type,
        createdAt: t.created_at,
        dayKey: formatInTimeZone(new Date(t.created_at), GIKI_TIMEZONE, 'yyyy-MM-dd'),
        status: statusOf(kind, t.amount),
    };
};

export const matchesFilter = (e: HistoryEvent, f: HistoryFilter) => {
    switch (f) {
        case 'all':
            return true;
        case 'padel':
            return e.isPadel;
        case 'refund':
            return e.isRefund;
        default:
            return e.category === f;
    }
};

export const matchesSearch = (e: HistoryEvent, q: string) => {
    const s = q.trim().toLowerCase();
    if (!s) return true;
    return [e.title, e.description, e.referenceId, e.rawType, e.id].some((v) => v?.toLowerCase().includes(s));
};

/** yyyy-MM key of an event, in GIKI time */
export const monthKeyOf = (e: HistoryEvent) => e.dayKey.slice(0, 7);

export const formatMonthKey = (key: string) =>
    formatInTimeZone(new Date(`${key}-15T12:00:00Z`), GIKI_TIMEZONE, 'MMMM yyyy');

export const formatDayHeader = (dayKey: string, now: Date = new Date()) => {
    const today = formatInTimeZone(now, GIKI_TIMEZONE, 'yyyy-MM-dd');
    const yesterday = formatInTimeZone(new Date(now.getTime() - 86_400_000), GIKI_TIMEZONE, 'yyyy-MM-dd');
    const d = new Date(`${dayKey}T12:00:00Z`);
    const label = formatInTimeZone(d, GIKI_TIMEZONE, 'd MMM');
    if (dayKey === today) return `Today, ${label}`;
    if (dayKey === yesterday) return `Yesterday, ${label}`;
    return formatInTimeZone(d, GIKI_TIMEZONE, 'EEE, d MMM');
};

export const formatEventTime = (iso: string) => formatInTimeZone(new Date(iso), GIKI_TIMEZONE, 'hh:mm a');

/** Full timestamp for disputes: "Mon, 14 Dec 2026 · 08:14:32 PM PKT" */
export const formatFullTimestamp = (iso: string) =>
    `${formatInTimeZone(new Date(iso), GIKI_TIMEZONE, 'EEE, d MMM yyyy · hh:mm:ss a')} PKT`;

export const formatAmount = (n: number) => Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 2 });

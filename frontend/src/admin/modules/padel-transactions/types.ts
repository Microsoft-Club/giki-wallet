/**
 * Admin padel transactions (issue #5). Expected backend contract (issue #6):
 *
 *   GET /padel/admin/transactions
 *     ?start_date=YYYY-MM-DD&end_date=YYYY-MM-DD   (inclusive, GIKI time)
 *     &page=1&page_size=20
 *     &type=BOOKING|BALL_PICKER|REFUND             (optional)
 *     &search=<name, email or reference>           (optional)
 *   -> PadelTransactionsResponse
 */
export type PadelTxnType = 'BOOKING' | 'BALL_PICKER' | 'REFUND';
export type PadelTxnStatus = 'PAID' | 'REFUNDED';

export interface PadelTransaction {
    id: string;
    reference: string; // booking code, e.g. PDL-4821
    created_at: string; // ISO timestamp
    user_name: string;
    user_email: string;
    slot_date: string; // YYYY-MM-DD
    start_time: string; // HH:mm
    type: PadelTxnType;
    /** Signed G-Bux amount: refunds are negative. Decimal as text, e.g. "500.00" */
    amount: string;
    status: PadelTxnStatus;
    /** Refunds only: who cancelled */
    cancelled_by?: 'USER' | 'ADMIN';
}

export interface PadelTxnBucket {
    count: number;
    amount: string; // decimal as text, absolute value
}

export interface PadelTransactionsSummary {
    /** Bookings + ball picker fees − refunds, for the whole selected period */
    total_collected: string;
    bookings: PadelTxnBucket;
    ball_picker: PadelTxnBucket;
    refunds: PadelTxnBucket;
}

export interface PadelTransactionsResponse {
    data: PadelTransaction[];
    total_count: number;
    summary: PadelTransactionsSummary;
}

export interface PadelTransactionsQuery {
    startDate: string;
    endDate: string;
    page: number;
    pageSize: number;
    type?: PadelTxnType;
    search?: string;
}

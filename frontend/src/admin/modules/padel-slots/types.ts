/**
 * Admin weekly padel slots, matching the backend contract from PR #18:
 *   GET /padel/admin/slots?start_date=YYYY-MM-DD&end_date=YYYY-MM-DD
 * (PADEL_ADMIN or SUPER_ADMIN only). Times are local GIKI time.
 */
export type SlotAvailability = 'FREE' | 'BOOKED';

export interface AdminSlotBooking {
    booking_id: string;
    user_id: string;
    user_name: string;
    user_email: string;
    ball_picker: boolean;
    /** Exact decimal as text, e.g. "500.00" */
    payment: string;
    society_name?: string;
    booked_at: string; // ISO timestamp
}

export interface AdminSlot {
    slot_id: string;
    slot_date: string; // YYYY-MM-DD
    start_time: string; // HH:mm or HH:mm:ss
    end_time: string;
    availability_status: SlotAvailability;
    /** null when the slot has no active booking */
    booking: AdminSlotBooking | null;
}

export interface AdminWeeklySlotsResponse {
    start_date: string;
    end_date: string;
    summary: { total: number; booked: number; free: number };
    slots: AdminSlot[];
}

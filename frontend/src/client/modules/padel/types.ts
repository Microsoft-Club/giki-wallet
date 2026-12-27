/**
 * Padel booking as returned to the signed-in user.
 *
 * Mirrors giki_padel.paddle_booking joined with giki_padel.paddle_slots.
 * slot_date / start_time / end_time are local GIKI time (Asia/Karachi).
 */
export type PadelCancelledBy = 'USER' | 'ADMIN';

export interface PadelBooking {
    booking_id: string;
    booking_code: string;
    court_name: string;
    slot_date: string; // YYYY-MM-DD
    start_time: string; // HH:mm or HH:mm:ss
    end_time: string; // HH:mm or HH:mm:ss
    ball_picker: boolean;
    slot_price: number;
    /** null while the ball picker fee is still undecided */
    ball_picker_fee: number | null;
    /** Total charged to the wallet for this booking */
    payment: number;
    is_cancelled: boolean;
    cancelled_by?: PadelCancelledBy | null;
    refunded_amount?: number | null;
    created_at: string;
}

export interface CancelPadelBookingResponse {
    booking_id: string;
    refunded_amount: number;
    new_balance?: number;
}

/** How a booking is shown on the My padel bookings page */
export type PadelBookingStatus =
    | 'UPCOMING_CANCELLABLE'
    | 'UPCOMING_LOCKED'
    | 'IN_PROGRESS'
    | 'PLAYED'
    | 'REFUNDED'
    | 'CANCELLED_BY_ADMIN';

/** A 1-hour slot the user picked on the weekly calendar (#9). */
export interface PadelSlotSelection {
    court_name: string;
    slot_date: string; // YYYY-MM-DD
    start_time: string; // HH:mm
    end_time: string; // HH:mm
}

export interface CreatePadelBookingRequest extends PadelSlotSelection {
    ball_picker: boolean;
}

export interface CreatePadelBookingResponse {
    booking: PadelBooking;
    new_balance?: number;
}

/** Why the backend refused a booking, so the UI can explain it. */
export type PadelBookingErrorCode = 'ALREADY_BOOKED_TODAY' | 'SLOT_TAKEN' | 'SLOT_IN_PAST' | 'INSUFFICIENT_BALANCE';

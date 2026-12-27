import { create } from 'zustand';
import { toast } from 'sonner';
import { getErrorMessage } from '@/lib/errors';
import { cancelPadelBooking, createPadelBooking, getMyPadelBookings } from './api';
import type { CreatePadelBookingRequest, PadelBooking } from './types';
import { formatGBux } from './utils';

interface PadelBookingsState {
    bookings: PadelBooking[];
    loading: boolean;
    error: string | null;
    cancellingId: string | null;
    fetchMyBookings: () => Promise<void>;
    creating: boolean;
    /** Books and pays for a slot. Returns the new booking; throws PadelBookingError on refusal. */
    createBooking: (req: CreatePadelBookingRequest) => Promise<PadelBooking>;
    /** Returns true when the booking was cancelled and refunded. */
    cancelBooking: (bookingId: string) => Promise<boolean>;
}

export const usePadelBookingsStore = create<PadelBookingsState>((set, get) => ({
    bookings: [],
    loading: false,
    error: null,
    cancellingId: null,
    creating: false,

    createBooking: async (req) => {
        set({ creating: true });
        try {
            const { booking } = await createPadelBooking(req);
            set((state) => ({ bookings: [...state.bookings, booking] }));
            return booking;
        } finally {
            set({ creating: false });
        }
    },

    fetchMyBookings: async () => {
        set({ loading: true, error: null });
        try {
            const bookings = await getMyPadelBookings();
            set({ bookings, loading: false });
        } catch (err) {
            set({ loading: false, error: getErrorMessage(err) });
        }
    },

    cancelBooking: async (bookingId) => {
        if (get().cancellingId) return false;
        set({ cancellingId: bookingId });
        try {
            const res = await cancelPadelBooking(bookingId);
            toast.success(`Booking cancelled. ${formatGBux(res.refunded_amount)} refunded to your wallet.`);
            await get().fetchMyBookings();
            return true;
        } catch (err) {
            toast.error(err instanceof Error && !('isAxiosError' in err) ? err.message : getErrorMessage(err));
            // The cutoff may have passed while the dialog was open: refresh so the UI locks.
            void get().fetchMyBookings();
            return false;
        } finally {
            set({ cancellingId: null });
        }
    },
}));

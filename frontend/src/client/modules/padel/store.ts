import { create } from 'zustand';
import { toast } from 'sonner';
import { getErrorMessage } from '@/lib/errors';
import { cancelPadelBooking, getMyPadelBookings } from './api';
import type { PadelBooking } from './types';
import { formatGBux } from './utils';

interface PadelBookingsState {
    bookings: PadelBooking[];
    loading: boolean;
    error: string | null;
    cancellingId: string | null;
    fetchMyBookings: () => Promise<void>;
    /** Returns true when the booking was cancelled and refunded. */
    cancelBooking: (bookingId: string) => Promise<boolean>;
}

export const usePadelBookingsStore = create<PadelBookingsState>((set, get) => ({
    bookings: [],
    loading: false,
    error: null,
    cancellingId: null,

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

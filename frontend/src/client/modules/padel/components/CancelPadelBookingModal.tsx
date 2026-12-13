import { Clock, Loader2, Lock } from 'lucide-react';
import { Modal } from '@/shared/components/ui/Modal';
import type { PadelBooking } from '../types';
import {
    canCancelForRefund,
    formatCutoff,
    formatFee,
    formatGBux,
    formatSlotDay,
    formatSlotTimeRange,
    getRefundAmount,
    getRefundCutoff,
    REFUND_CUTOFF_HOURS,
} from '../utils';

interface CancelPadelBookingModalProps {
    booking: PadelBooking | null;
    now: Date;
    isCancelling: boolean;
    onClose: () => void;
    onConfirm: (booking: PadelBooking) => void;
}

const Row = ({ label, value, className }: { label: string; value: string; className?: string }) => (
    <div className="flex justify-between gap-3 text-sm">
        <span className="text-slate-500">{label}</span>
        <b className={className ?? 'font-bold text-slate-900'}>{value}</b>
    </div>
);

export const CancelPadelBookingModal = ({
    booking,
    now,
    isCancelling,
    onClose,
    onConfirm,
}: CancelPadelBookingModalProps) => {
    if (!booking) return null;

    // Re-checked on every tick: if the cutoff passes while the dialog is open, block the cancel.
    const stillRefundable = canCancelForRefund(booking, now);
    const cutoff = getRefundCutoff(booking);
    const refund = getRefundAmount(booking);
    const refundLabel =
        booking.ball_picker && booking.ball_picker_fee == null
            ? `+${booking.slot_price.toLocaleString('en-US')} + [FEE] G-Bux`
            : `+${formatGBux(refund)}`;

    return (
        <Modal
            isOpen
            onClose={() => !isCancelling && onClose()}
            title="Cancel booking?"
            size="md"
            footer={
                <div className="flex gap-2.5 justify-end">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={isCancelling}
                        className="h-11 px-5 rounded-full border border-slate-200 bg-white text-slate-900 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50"
                    >
                        Keep booking
                    </button>
                    <button
                        type="button"
                        onClick={() => onConfirm(booking)}
                        disabled={isCancelling || !stillRefundable}
                        className="h-11 px-5 rounded-full bg-red-600 text-white text-sm font-semibold inline-flex items-center gap-2 hover:bg-red-700 disabled:bg-gray-200 disabled:text-gray-500 disabled:cursor-not-allowed"
                    >
                        {isCancelling ? (
                            <>
                                <Loader2 className="w-4 h-4 animate-spin" />
                                Cancelling…
                            </>
                        ) : stillRefundable ? (
                            'Yes, cancel & refund'
                        ) : (
                            <>
                                <Lock className="w-4 h-4" />
                                Cancellation closed
                            </>
                        )}
                    </button>
                </div>
            }
        >
            <div className="flex flex-col gap-4">
                <div className="flex gap-3.5 items-center bg-slate-50 rounded-2xl p-3.5">
                    <span className="w-12 h-12 rounded-full bg-primary text-white flex items-center justify-center shrink-0 text-lg font-black">
                        P
                    </span>
                    <div>
                        <b className="text-base">
                            {booking.court_name} · {formatSlotDay(booking, now)}
                        </b>
                        <div className="text-[13px] text-slate-500">
                            {formatSlotTimeRange(booking)} · Code {booking.booking_code}
                        </div>
                    </div>
                </div>

                <Row label="Slot" value={formatGBux(booking.slot_price)} />
                {booking.ball_picker && <Row label="Ball picker" value={`${formatFee(booking.ball_picker_fee)} G-Bux`} />}
                <div className="border-t border-slate-100 pt-3">
                    <Row
                        label="Refund to your wallet"
                        value={stillRefundable ? refundLabel : '0 G-Bux'}
                        className={stillRefundable ? 'font-bold text-green-700' : 'font-bold text-slate-500'}
                    />
                </div>

                {stillRefundable ? (
                    <div className="flex gap-3 items-start rounded-2xl px-3.5 py-3 text-[13px] leading-relaxed bg-amber-50 border border-amber-200 text-amber-900">
                        <Clock className="w-[18px] h-[18px] shrink-0 mt-0.5 text-amber-700" />
                        <p>
                            You're inside the free window. Refunds close at <b>{formatCutoff(cutoff, now)}</b>,{' '}
                            {REFUND_CUTOFF_HOURS} hours before your slot.
                        </p>
                    </div>
                ) : (
                    <div className="flex gap-3 items-start rounded-2xl px-3.5 py-3 text-[13px] leading-relaxed bg-red-50 border border-red-200 text-red-900">
                        <Lock className="w-[18px] h-[18px] shrink-0 mt-0.5 text-red-700" />
                        <p>
                            The refund window closed at <b>{formatCutoff(cutoff, now)}</b>. Bookings can't be cancelled
                            within {REFUND_CUTOFF_HOURS} hours of the start time.
                        </p>
                    </div>
                )}
            </div>
        </Modal>
    );
};

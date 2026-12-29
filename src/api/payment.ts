import API from './axios';

// Read only: the app takes no payment (decided 2026-12-29). Paid entries are
// made outside the app, and this lists what the player has paid there.

export interface Invoice {
  _id: string;
  amount: number;
  /** created | paid | failed | refund_due | refunded */
  status: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  createdAt: string;
  updatedAt?: string;
  tournamentId?: string;
  categoryId?: string;
  baseAmount?: number;
  feeBreakdown?: { razorpayFee: number; platformFee: number; gst: number };
  tournament?: { name: string; sport?: string };
  category?: { name: string };
}

export const getMyPayments = async (): Promise<Invoice[]> => {
  const response = await API.get('/payments/my-payments');
  return response.data?.data?.data || response.data?.data || [];
};

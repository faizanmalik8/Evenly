/** Matches public.payments, public.pair_balances and public.group_member_balances
 * (supabase/migrations/20261213160000_payments.sql). */
export type PaymentStatus = 'pending' | 'confirmed' | 'rejected' | 'cancelled';

export type Payment = {
  id: string;
  group_id: string;
  payer_id: string;
  receiver_id: string;
  amount: number;
  from_method: string | null;
  to_method: string | null;
  note: string | null;
  status: PaymentStatus;
  reject_reason: string | null;
  created_at: string;
  responded_at: string | null;
};

/** Positive a_owes_b: user_a owes user_b. */
export type PairBalance = {
  group_id: string;
  user_a: string;
  user_b: string;
  a_owes_b: number;
};

export type NewPayment = {
  groupId: string;
  receiverId: string;
  amount: number;
  fromMethodId: string | null;
  toMethodId: string | null;
  note: string | null;
};

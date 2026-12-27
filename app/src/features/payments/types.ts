/** Matches public.payments, public.settlements, public.my_pair_balances() and
 * public.group_balance_summary() (migrations 20261213160000, 20261220120000, 20261228120000). */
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
  settlement_id: string | null;
  created_at: string;
  responded_at: string | null;
};

export type SettlementStatus = 'pending' | 'confirmed' | 'rejected' | 'cancelled' | 'outdated';

export type SettlementLine = {
  group_id: string;
  group_name: string;
  debtor_id: string;
  creditor_id: string;
  amount: number;
};

export type Settlement = {
  id: string;
  payer_id: string;
  receiver_id: string;
  payer_name: string;
  receiver_name: string;
  amount: number;
  from_method: string | null;
  to_method: string | null;
  note: string | null;
  status: SettlementStatus;
  reject_reason: string | null;
  created_at: string;
  responded_at: string | null;
  lines: SettlementLine[];
};

export type NewSettlement = {
  otherId: string;
  expectedAmount: number;
  fromMethodId: string | null;
  toMethodId: string | null;
  note: string | null;
};

/** Positive a_owes_b: user_a owes user_b. */
export type PairBalance = {
  group_id: string;
  user_a: string;
  user_b: string;
  a_owes_b: number;
};

/** A Simplify step (E6): `from` would pay `to`. */
export type Transfer = { from: string; to: string; amount: number };

/** group_balance_summary(): group-wide numbers, and only the Simplify steps that include me. */
export type GroupSummary = {
  total_pending: number;
  open_pairs: number;
  step_count: number;
  my_steps: Transfer[];
};

export type NewPayment = {
  groupId: string;
  receiverId: string;
  amount: number;
  fromMethodId: string | null;
  toMethodId: string | null;
  note: string | null;
};

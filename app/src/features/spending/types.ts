// My Spending (Feature List G1-G4) plus personal expenses (NOTES 2026-12-18).
// Rows come from public.my_spending()
// (supabase/migrations/20261218140000_delete_group_personal_expenses.sql): only my own.

export type SpendingRow = {
  /** 'group': my share of a group bill. 'personal': an expense I added myself. */
  kind: 'group' | 'personal';
  /** The bill's id, or the personal expense's id. */
  expense_id: string;
  group_id: string | null;
  group_name: string | null;
  title: string;
  /** YYYY-MM-DD. Spending is counted by this date. */
  expense_date: string;
  category_id: string | null;
  category_name: string | null;
  category_icon: string | null;
  /** My share of the bill, or the personal amount, in whole rupees. */
  share_amount: number;
  /** Personal expenses only. */
  note: string | null;
  /** A group bill I can still open (I haven't left, the group isn't deleted). */
  can_open: boolean;
  /** The creator deleted the group: its bill still counts. */
  group_deleted: boolean;
};

/** Matches public.personal_expenses. */
export type PersonalExpense = {
  id: string;
  title: string;
  amount: number;
  category_id: string | null;
  expense_date: string;
  note: string | null;
};

export type PersonalExpenseInput = Omit<PersonalExpense, 'id'>;

/** A calendar month, "YYYY-MM". */
export type MonthKey = string;

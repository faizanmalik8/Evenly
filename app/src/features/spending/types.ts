// My Spending (Feature List G1-G4). Rows come from public.my_spending()
// (supabase/migrations/20261218120000_spending.sql): only my own shares.

export type SpendingRow = {
  expense_id: string;
  group_id: string;
  group_name: string;
  title: string;
  /** The bill's date, YYYY-MM-DD. Spending is counted by this date. */
  expense_date: string;
  category_id: string | null;
  category_name: string | null;
  category_icon: string | null;
  /** My share of the bill in whole rupees (what I owe for it, not what I paid). */
  share_amount: number;
  /** False after I left the group: it still counts, but the bill can't be opened. */
  can_open: boolean;
};

/** A calendar month, "YYYY-MM". */
export type MonthKey = string;

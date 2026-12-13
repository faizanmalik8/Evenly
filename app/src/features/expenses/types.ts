import type { SplitMode } from '@/lib/split';

/** Matches public.categories (supabase/migrations/20261213120000_expenses.sql). */
export type Category = { id: string; name: string; icon: string | null; owner_id: string | null };

export type ExpensePayer = { user_id: string; amount_paid: number; position: number };
export type ExpenseShare = {
  user_id: string;
  share_amount: number;
  position: number;
  custom_amount: number | null;
  exact_numerator: number | string;
  exact_denominator: number | string;
};
export type ExpenseDebt = { debtor_id: string; creditor_id: string; amount: number };
export type ExpenseItem = {
  id: string;
  name: string;
  price: number;
  position: number;
  sharers: string[];
};

export type Expense = {
  id: string;
  group_id: string;
  title: string;
  expense_date: string;
  created_at: string;
  created_by: string;
  split: SplitMode;
  subtotal: number;
  tax_amount: number;
  service_charge: number;
  tip_amount: number;
  total_amount: number;
  status: 'open' | 'locked' | 'deleted';
  category: Pick<Category, 'name' | 'icon'> | null;
  payers: ExpensePayer[];
  shares: ExpenseShare[];
  debts: ExpenseDebt[];
  /** Detail view only. */
  items?: ExpenseItem[];
};

/** What create_expense() accepts. */
export type NewExpense = {
  group_id: string;
  title: string;
  category_id: string | null;
  expense_date: string;
  split: SplitMode;
  subtotal: number;
  tax_amount: number;
  service_charge: number;
  tip_amount: number;
  participants: string[];
  payers: { user_id: string; amount: number }[];
  items?: { name: string; price: number; sharers: string[] }[];
  custom?: Record<string, number>;
};

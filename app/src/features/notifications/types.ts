// Notifications: the in-app inbox (F2). Rows are created by database triggers
// (supabase/migrations/20261214120000_notifications.sql); the app only reads and marks read.

export type NotificationType =
  | 'member_joined'
  | 'expense_added'
  | 'change_requested'
  | 'change_approved'
  | 'change_rejected'
  | 'payment_sent'
  | 'payment_confirmed'
  | 'payment_rejected'
  | 'balance_overdue'
  | 'settlement_sent'
  | 'settlement_confirmed'
  | 'settlement_rejected'
  | 'settlement_outdated'
  | 'member_added'
  | 'members_added_summary'
  | 'member_removed'
  | 'member_declined_group'
  | 'share_changed';

export type NotificationData = {
  group_id?: string;
  expense_id?: string;
  payment_id?: string;
  settlement_id?: string;
  /** The screen to open, e.g. /groups/<id>?tab=balances or /people/<id>. */
  url?: string;
};

export type AppNotification = {
  id: string;
  type: NotificationType;
  /** Headline, e.g. "Ali added Dinner, Rs 1,200". */
  title: string;
  /** Detail and group name, e.g. "Your share is Rs 600 · Murree Trip". */
  body: string;
  data: NotificationData;
  is_read: boolean;
  created_at: string;
};

/** Matches public.profiles (supabase/migrations/20261212120000_identity.sql). */
export type Profile = {
  id: string;
  full_name: string;
  /** E.164, e.g. +923001234567. Null until first-time setup is done. */
  phone: string | null;
  phone_verified: boolean;
  /** Default true. When false, nobody can add this user directly to groups. */
  allow_direct_add?: boolean;
  created_at: string;
};

export type PaymentMethodType = 'bank' | 'raast' | 'jazzcash' | 'easypaisa' | 'other';

/** Matches public.payment_methods. */
export type PaymentMethod = {
  id: string;
  user_id: string;
  type: PaymentMethodType;
  title: string;
  account_holder: string;
  account_number: string;
  is_default: boolean;
  created_at: string;
};

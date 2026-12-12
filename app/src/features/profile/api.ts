import { ApiError, unwrap } from '@/lib/apiError';
import { getSupabase } from '@/lib/supabase';
import type { PaymentMethodInput } from './schemas';
import type { PaymentMethod, Profile } from './types';

const PROFILE_COLUMNS = 'id, full_name, phone, phone_verified, created_at';
const METHOD_COLUMNS =
  'id, user_id, type, title, account_holder, account_number, is_default, created_at';

/** PostgREST says the table is missing: the migration has not been applied to this project. */
function explainMissingTable(error: unknown): never {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === 'PGRST205' || code === '42P01') {
    throw new ApiError(
      "The database isn't set up yet. Apply the migrations with `supabase db push`, then retry.",
      { status: 500, code: String(code) },
    );
  }
  throw error;
}

export async function fetchMyProfile(userId: string): Promise<Profile> {
  try {
    const data = unwrap(
      await getSupabase().from('profiles').select(PROFILE_COLUMNS).eq('id', userId).maybeSingle(),
    );
    if (!data) {
      throw new ApiError("Your profile wasn't found. Try logging out and in again.", {
        status: 404,
      });
    }
    return data as Profile;
  } catch (e) {
    return explainMissingTable(e);
  }
}

export async function updateMyProfile(
  userId: string,
  patch: { full_name?: string; phone?: string },
): Promise<Profile> {
  const data = unwrap(
    await getSupabase()
      .from('profiles')
      .update(patch)
      .eq('id', userId)
      .select(PROFILE_COLUMNS)
      .single(),
  );
  return data as Profile;
}

export async function fetchPaymentMethods(userId: string): Promise<PaymentMethod[]> {
  try {
    const data = unwrap(
      await getSupabase()
        .from('payment_methods')
        .select(METHOD_COLUMNS)
        .eq('user_id', userId)
        .order('is_default', { ascending: false })
        .order('created_at', { ascending: true }),
    );
    return (data ?? []) as PaymentMethod[];
  } catch (e) {
    return explainMissingTable(e);
  }
}

function toRow(input: PaymentMethodInput) {
  return {
    type: input.type,
    title: input.title,
    account_holder: input.accountHolder,
    account_number: input.accountNumber,
    is_default: input.isDefault,
  };
}

export async function createPaymentMethod(userId: string, input: PaymentMethodInput) {
  unwrap(
    await getSupabase()
      .from('payment_methods')
      .insert({ ...toRow(input), user_id: userId }),
  );
}

export async function updatePaymentMethod(id: string, input: PaymentMethodInput) {
  const row = toRow(input);
  // Turning the default off directly would leave no default; set another one instead.
  const patch = input.isDefault ? row : { ...row, is_default: undefined };
  unwrap(await getSupabase().from('payment_methods').update(patch).eq('id', id));
}

export async function setDefaultPaymentMethod(id: string) {
  unwrap(await getSupabase().from('payment_methods').update({ is_default: true }).eq('id', id));
}

export async function deletePaymentMethod(id: string) {
  unwrap(await getSupabase().from('payment_methods').delete().eq('id', id));
}

import { ApiError, unwrap } from '@/lib/apiError';
import { getSupabase } from '@/lib/supabase';
import type { Person } from './types';

/** The People list tables or functions are missing: that migration has not been applied yet. */
function explainPeopleMissing(error: unknown): never {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === 'PGRST205' || code === 'PGRST202' || code === '42P01' || code === '42883') {
    throw new ApiError(
      'The People list update is not in the database yet. Paste 20261228180000_people_list.sql into the Supabase SQL Editor, then retry.',
      { status: 500, code: String(code) },
    );
  }
  throw error;
}

/** Everyone in my private People list (from my_people()). */
export async function fetchMyPeople(): Promise<Person[]> {
  try {
    const data = unwrap(await getSupabase().rpc('my_people'));
    return (data as Person[]) ?? [];
  } catch (e) {
    return explainPeopleMissing(e);
  }
}

export async function setPersonFavorite(personId: string, on: boolean): Promise<void> {
  try {
    unwrap(
      await getSupabase().rpc('set_person_favorite', {
        p_person: personId,
        p_on: on,
      }),
    );
  } catch (e) {
    return explainPeopleMissing(e);
  }
}

export async function setPersonNickname(personId: string, nickname: string | null): Promise<void> {
  try {
    unwrap(
      await getSupabase().rpc('set_person_nickname', {
        p_person: personId,
        p_nickname: nickname,
      }),
    );
  } catch (e) {
    return explainPeopleMissing(e);
  }
}

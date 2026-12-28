/** Matches public.my_people() (supabase/migrations/20261228180000_people_list.sql). */
export type Person = {
  person_id: string;
  full_name: string;
  phone: string | null;
  is_favorite: boolean;
  nickname: string | null;
  last_together_at: string | null;
  shares_group: boolean;
};

/** What a screen renders for a person's name. */
export type DisplayName = {
  /** Main line: nickname if set, else real name (with ••567 if duplicated in my list). */
  main: string;
  /** Second line: real name when a nickname is shown, otherwise null. */
  secondary: string | null;
  /** Always the real name (for money confirmations and WhatsApp). */
  realName: string;
};

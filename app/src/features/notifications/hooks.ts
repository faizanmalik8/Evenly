import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getSupabase } from '@/lib/supabase';
import { fetchInbox, fetchUnreadCount, markNotificationsRead } from './api';
import type { AppNotification } from './types';

export const notificationKeys = {
  all: ['notifications'] as const,
  inbox: () => ['notifications', 'inbox'] as const,
  unread: () => ['notifications', 'unread'] as const,
};

export function useInbox() {
  return useQuery({ queryKey: notificationKeys.inbox(), queryFn: fetchInbox });
}

/** Unread count for the tab dot. A failure just hides the dot. */
export function useUnreadCount() {
  return useQuery({ queryKey: notificationKeys.unread(), queryFn: fetchUnreadCount });
}

export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: markNotificationsRead,
    // Show it read at once; the refetch afterwards confirms it.
    onMutate: (ids) => {
      qc.setQueryData<AppNotification[]>(notificationKeys.inbox(), (list) =>
        list?.map((n) => (ids === null || ids.includes(n.id) ? { ...n, is_read: true } : n)),
      );
    },
    onSettled: () => qc.invalidateQueries({ queryKey: notificationKeys.all }),
  });
}

/**
 * Live inbox: a new notification for me refreshes the inbox and the dot, and the money screens
 * (something happened in one of my groups). Realtime applies RLS, so only my own rows arrive.
 */
export function useInboxLiveUpdates(me: string) {
  const qc = useQueryClient();
  useEffect(() => {
    const supabase = getSupabase();
    const channel = supabase
      .channel(`inbox-${me}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${me}` },
        () => {
          void qc.invalidateQueries({ queryKey: notificationKeys.all });
          void qc.invalidateQueries({ queryKey: ['payments'] });
          void qc.invalidateQueries({ queryKey: ['groups'] });
          void qc.invalidateQueries({ queryKey: ['people'] });
          void qc.invalidateQueries({ queryKey: ['expenses'] });
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [me, qc]);
}

let pushRefreshedFor: string | null = null;

/**
 * Once per signed-in user per app start: if notifications are already allowed, register this
 * device again (tokens can change, and a new account on this device needs its own row).
 */
export function useRefreshPushOnStart(me: string) {
  useEffect(() => {
    if (pushRefreshedFor === me) return;
    pushRefreshedFor = me;
    void import('./push').then((p) => p.refreshPush());
  }, [me]);
}

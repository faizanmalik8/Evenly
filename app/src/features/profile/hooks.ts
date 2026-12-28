import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/app/authContext';
import {
  createPaymentMethod,
  deletePaymentMethod,
  fetchMyProfile,
  fetchPaymentMethods,
  setDefaultPaymentMethod,
  updateMyProfile,
  updatePaymentMethod,
} from './api';
import type { PaymentMethodInput } from './schemas';

export const profileKeys = {
  me: (userId: string) => ['profile', userId] as const,
  paymentMethods: (userId: string) => ['payment-methods', userId] as const,
};

/** The signed-in user's id. Only call inside protected screens. */
export function useUserId(): string {
  const auth = useAuth();
  if (auth.status !== 'signedIn') throw new Error('useUserId needs a signed-in user');
  return auth.session.user.id;
}

/** The signed-in user's profile. `enabled` lets the route guard call it before sign-in is known. */
export function useMyProfile(userId: string | undefined) {
  return useQuery({
    queryKey: profileKeys.me(userId ?? 'none'),
    queryFn: () => fetchMyProfile(userId as string),
    enabled: Boolean(userId),
  });
}

export function useUpdateProfile() {
  const userId = useUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: { full_name?: string; phone?: string; allow_direct_add?: boolean }) =>
      updateMyProfile(userId, patch),
    onSuccess: (profile) => qc.setQueryData(profileKeys.me(userId), profile),
  });
}

export function usePaymentMethods() {
  const userId = useUserId();
  return useQuery({
    queryKey: profileKeys.paymentMethods(userId),
    queryFn: () => fetchPaymentMethods(userId),
  });
}

function useInvalidateMethods() {
  const userId = useUserId();
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: profileKeys.paymentMethods(userId) });
}

export function useSavePaymentMethod(id: string | undefined) {
  const userId = useUserId();
  const invalidate = useInvalidateMethods();
  return useMutation({
    mutationFn: (input: PaymentMethodInput) =>
      id ? updatePaymentMethod(id, input) : createPaymentMethod(userId, input),
    onSuccess: invalidate,
  });
}

export function useSetDefaultPaymentMethod() {
  const invalidate = useInvalidateMethods();
  return useMutation({ mutationFn: setDefaultPaymentMethod, onSuccess: invalidate });
}

export function useDeletePaymentMethod() {
  const invalidate = useInvalidateMethods();
  return useMutation({ mutationFn: deletePaymentMethod, onSuccess: invalidate });
}

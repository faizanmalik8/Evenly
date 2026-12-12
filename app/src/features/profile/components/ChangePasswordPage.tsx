import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { AppHeader, Button, FormMessage, Input } from '@/components/ui';
import { useAuth } from '@/app/authContext';
import { describeAuthError } from '@/features/auth/authErrors';
import { useChangePassword } from '@/features/auth/hooks';
import { MIN_PASSWORD, newPasswordSchema } from '@/features/auth/schemas';
import { useGoBack } from '@/lib/useGoBack';

const changePasswordSchema = z
  .object({ currentPassword: z.string().min(1, 'Enter your current password') })
  .and(newPasswordSchema);
type ChangePasswordValues = z.input<typeof changePasswordSchema>;

/** Change password (A5, no Figma frame). Asks for the current password first. */
export default function ChangePasswordPage() {
  const auth = useAuth();
  const email = auth.status === 'signedIn' ? (auth.session.user.email ?? '') : '';
  const change = useChangePassword();
  const goBack = useGoBack('/profile/settings');
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ChangePasswordValues, unknown, ReturnType<typeof changePasswordSchema.parse>>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', password: '', confirmPassword: '' },
  });

  return (
    <>
      <AppHeader title="Change password" onBack={goBack} />
      <main className="px-4 pb-8">
        <form
          onSubmit={handleSubmit((v) =>
            change.mutate(
              { email, currentPassword: v.currentPassword, newPassword: v.password },
              { onSuccess: () => reset() },
            ),
          )}
          noValidate
          className="flex flex-col gap-5"
        >
          <Input
            label="Current password"
            type="password"
            autoComplete="current-password"
            error={errors.currentPassword?.message}
            {...register('currentPassword')}
          />
          <Input
            label="New password"
            type="password"
            autoComplete="new-password"
            hint={`At least ${MIN_PASSWORD} characters`}
            error={errors.password?.message}
            {...register('password')}
          />
          <Input
            label="Confirm new password"
            type="password"
            autoComplete="new-password"
            error={errors.confirmPassword?.message}
            {...register('confirmPassword')}
          />
          {change.isError && <FormMessage>{describeAuthError(change.error)}</FormMessage>}
          {change.isSuccess && (
            <FormMessage tone="success">Your password has been changed.</FormMessage>
          )}
          <Button type="submit" fullWidth loading={change.isPending}>
            Change password
          </Button>
        </form>
      </main>
    </>
  );
}

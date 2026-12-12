import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { Button, ErrorState, FormMessage, Input, LoadingState } from '@/components/ui';
import { useAuth } from '@/app/authContext';
import { describeAuthError } from '../authErrors';
import { useSetPassword } from '../hooks';
import { MIN_PASSWORD, newPasswordSchema, type NewPasswordValues } from '../schemas';
import { AuthScreen } from './AuthScreen';

/**
 * Opened from the reset email. Supabase reads the link and signs the user in for this purpose,
 * so a session means the link worked. The route is open to everyone ('any') so that an expired
 * link shows a clear message here instead of a silent redirect.
 */
export default function ResetPasswordPage() {
  const auth = useAuth();
  const setPassword = useSetPassword();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<NewPasswordValues, unknown, ReturnType<typeof newPasswordSchema.parse>>({
    resolver: zodResolver(newPasswordSchema),
    defaultValues: { password: '', confirmPassword: '' },
  });

  if (auth.status === 'loading') return <LoadingState label="Checking your reset link…" />;
  if (auth.status === 'error') {
    return (
      <ErrorState
        title="Couldn't check your reset link"
        description={auth.message}
        onRetry={auth.retry}
      />
    );
  }
  if (auth.status === 'signedOut') {
    return (
      <AuthScreen
        title="This link has expired"
        subtitle="Reset links work once and only for a short time. Ask for a new one."
        backTo="/login"
      >
        <Link
          to="/forgot-password"
          replace
          className="inline-flex h-[52px] w-full items-center justify-center rounded-control bg-primary px-5 text-button font-semibold text-white"
        >
          Send a new link
        </Link>
      </AuthScreen>
    );
  }

  if (setPassword.isSuccess) {
    return (
      <AuthScreen
        title="Password changed"
        subtitle="You're logged in with your new password."
        backTo="/"
      >
        <Link
          to="/"
          replace
          className="inline-flex h-[52px] w-full items-center justify-center rounded-control bg-primary px-5 text-button font-semibold text-white"
        >
          Continue
        </Link>
      </AuthScreen>
    );
  }

  return (
    <AuthScreen title="Choose a new password" subtitle={auth.session.user.email} backTo="/">
      <form
        onSubmit={handleSubmit((v) => setPassword.mutate(v.password))}
        noValidate
        className="flex flex-col gap-5"
      >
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
        {setPassword.isError && <FormMessage>{describeAuthError(setPassword.error)}</FormMessage>}
        <Button type="submit" fullWidth loading={setPassword.isPending}>
          Save new password
        </Button>
      </form>
    </AuthScreen>
  );
}

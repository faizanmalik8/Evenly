import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { Button, FormMessage, Input } from '@/components/ui';
import { describeAuthError } from '../authErrors';
import { useSignUp } from '../hooks';
import { MIN_PASSWORD, signUpSchema, type SignUpValues } from '../schemas';
import { AuthScreen } from './AuthScreen';

/**
 * Figma "Sign up" plus a Confirm password field (NOTES.md). No email verification for now:
 * on success Supabase signs the user in and the route guard moves them on to first-time setup.
 */
export default function SignUpPage() {
  const signUp = useSignUp();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<SignUpValues, unknown, ReturnType<typeof signUpSchema.parse>>({
    resolver: zodResolver(signUpSchema),
    defaultValues: { fullName: '', email: '', password: '', confirmPassword: '' },
  });

  const onSubmit = handleSubmit((v) =>
    signUp.mutate({ fullName: v.fullName, email: v.email, password: v.password }),
  );

  return (
    <AuthScreen
      title="Create your account"
      subtitle="Start splitting bills with friends in seconds."
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" replace className="font-semibold text-primary">
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
        <Input
          label="Full name"
          autoComplete="name"
          error={errors.fullName?.message}
          {...register('fullName')}
        />
        <Input
          label="Email address"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          error={errors.email?.message}
          {...register('email')}
        />
        <Input
          label="Password"
          type="password"
          autoComplete="new-password"
          hint={`At least ${MIN_PASSWORD} characters`}
          error={errors.password?.message}
          {...register('password')}
        />
        <Input
          label="Confirm password"
          type="password"
          autoComplete="new-password"
          error={errors.confirmPassword?.message}
          {...register('confirmPassword')}
        />
        {signUp.isError && <FormMessage>{describeAuthError(signUp.error)}</FormMessage>}
        {signUp.data?.needsEmailConfirmation && (
          <FormMessage tone="success">
            Account created. Check your email for a link to confirm it, then log in.
          </FormMessage>
        )}
        <Button type="submit" fullWidth loading={signUp.isPending}>
          Create account
        </Button>
      </form>
    </AuthScreen>
  );
}

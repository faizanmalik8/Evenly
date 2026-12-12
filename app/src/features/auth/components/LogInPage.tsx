import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { Button, FormMessage, Input } from '@/components/ui';
import { describeAuthError } from '../authErrors';
import { useLogIn } from '../hooks';
import { logInSchema, type LogInValues } from '../schemas';
import { AuthScreen } from './AuthScreen';

/** Figma "Log in". On success the route guard takes the user into the app. */
export default function LogInPage() {
  const logIn = useLogIn();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LogInValues, unknown, ReturnType<typeof logInSchema.parse>>({
    resolver: zodResolver(logInSchema),
    defaultValues: { email: '', password: '' },
  });

  return (
    <AuthScreen
      title="Welcome back"
      subtitle="Log in to check your groups and balances."
      footer={
        <>
          New to Evenly?{' '}
          <Link to="/signup" replace className="font-semibold text-primary">
            Create account
          </Link>
        </>
      }
    >
      <form
        onSubmit={handleSubmit((v) => logIn.mutate(v))}
        noValidate
        className="flex flex-col gap-5"
      >
        <Input
          label="Email address"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          error={errors.email?.message}
          {...register('email')}
        />
        <div className="relative">
          <Input
            label="Password"
            type="password"
            autoComplete="current-password"
            error={errors.password?.message}
            {...register('password')}
          />
          <span className="absolute -top-1 right-0">
            <Link
              to="/forgot-password"
              className="tap-target flex min-h-6 items-center text-label font-semibold text-primary"
            >
              Forgot password?
            </Link>
          </span>
        </div>
        {logIn.isError && <FormMessage>{describeAuthError(logIn.error)}</FormMessage>}
        <Button type="submit" fullWidth loading={logIn.isPending}>
          Log in
        </Button>
      </form>
    </AuthScreen>
  );
}

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { Button, FormMessage, Input } from '@/components/ui';
import { describeAuthError } from '../authErrors';
import { useSendPasswordReset } from '../hooks';
import { forgotPasswordSchema, type ForgotPasswordValues } from '../schemas';
import { AuthScreen } from './AuthScreen';

/** No Figma frame: built in the Log in style. Sends a reset link that opens /reset-password. */
export default function ForgotPasswordPage() {
  const send = useSendPasswordReset();
  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm<ForgotPasswordValues, unknown, ReturnType<typeof forgotPasswordSchema.parse>>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });

  return (
    <AuthScreen
      title="Reset your password"
      subtitle="Enter the email you signed up with. We'll send you a link to choose a new password."
      backTo="/login"
      footer={
        <>
          Remembered it?{' '}
          <Link to="/login" replace className="font-semibold text-primary">
            Log in
          </Link>
        </>
      }
    >
      <form
        onSubmit={handleSubmit((v) => send.mutate(v.email))}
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
        {send.isError && <FormMessage>{describeAuthError(send.error)}</FormMessage>}
        {send.isSuccess && (
          <FormMessage tone="success">
            If an account exists for {getValues('email').trim()}, a reset link is on its way. Open
            it on this device. It can take a few minutes, so check your spam folder too.
          </FormMessage>
        )}
        <Button type="submit" fullWidth loading={send.isPending}>
          {send.isSuccess ? 'Send again' : 'Send reset link'}
        </Button>
      </form>
    </AuthScreen>
  );
}

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Button, FormMessage } from '@/components/ui';
import { describeError } from '@/lib/queryClient';
import { isUniqueViolation } from '@/lib/apiError';
import { useLogOut } from '@/features/auth/hooks';
import { useUpdateProfile } from '../hooks';
import { PHONE_TAKEN, setupSchema, type SetupValues } from '../schemas';
import { PhoneInput } from './PhoneInput';

/**
 * First-time setup (no Figma frame): the phone number is required before using the app.
 * When it is saved, the profile cache updates and the route guard moves the user to Home.
 */
export default function SetupPage() {
  const update = useUpdateProfile();
  const logOut = useLogOut();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<SetupValues, unknown, ReturnType<typeof setupSchema.parse>>({
    resolver: zodResolver(setupSchema),
    defaultValues: { phone: '' },
  });

  return (
    <main className="flex min-h-dvh flex-col px-4 pt-10 pb-[max(24px,env(safe-area-inset-bottom))]">
      <div className="flex flex-col gap-1">
        <p className="text-small font-semibold text-primary">One last step</p>
        <h1 className="text-display font-bold">Add your mobile number</h1>
        <p className="text-body text-muted">
          Members of your groups see it so they can reach you about payments. Only Pakistani mobile
          numbers work for now.
        </p>
      </div>
      <form
        onSubmit={handleSubmit((v) => update.mutate({ phone: v.phone }))}
        noValidate
        className="mt-6 flex flex-col gap-5"
      >
        <PhoneInput autoFocus error={errors.phone?.message} {...register('phone')} />
        {update.isError && (
          <FormMessage>
            {isUniqueViolation(update.error) ? PHONE_TAKEN : describeError(update.error)}
          </FormMessage>
        )}
        <Button type="submit" fullWidth loading={update.isPending}>
          Continue
        </Button>
      </form>
      <p className="mt-auto pt-8 text-center text-body text-muted">
        Not you?{' '}
        <button
          type="button"
          onClick={() => logOut.mutate()}
          className="tap-target font-semibold text-primary"
        >
          Log out
        </button>
      </p>
    </main>
  );
}

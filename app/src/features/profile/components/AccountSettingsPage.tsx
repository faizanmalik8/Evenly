import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import {
  AppHeader,
  Button,
  Card,
  FormMessage,
  Input,
  ListGroup,
  ListRow,
  QueryBoundary,
  Switch,
} from '@/components/ui';
import { describeAuthError } from '@/features/auth/authErrors';
import { useLogOut } from '@/features/auth/hooks';
import { isUniqueViolation } from '@/lib/apiError';
import { toLocalInput } from '@/lib/phone';
import { describeError } from '@/lib/queryClient';
import { useGoBack } from '@/lib/useGoBack';
import { useMyProfile, useUpdateProfile, useUserId } from '../hooks';
import { editProfileSchema, PHONE_TAKEN, type EditProfileValues } from '../schemas';
import type { Profile } from '../types';
import { PhoneInput } from './PhoneInput';

/** Account settings (A5, no Figma frame): edit name and phone, change password, log out. */
export default function AccountSettingsPage() {
  const userId = useUserId();
  const profile = useMyProfile(userId);
  const goBack = useGoBack('/profile');
  const logOut = useLogOut();

  return (
    <>
      <AppHeader title="Account settings" onBack={goBack} />
      <main className="flex flex-col gap-5 px-4 pb-8">
        <QueryBoundary
          query={profile}
          loadingLabel="Loading your details…"
          errorTitle="Couldn't load your details"
        >
          {(p) => (
            <>
              <EditProfileForm key={`${p.full_name}|${p.phone}`} profile={p} />
              <DirectAddSetting profile={p} />
            </>
          )}
        </QueryBoundary>
        <ListGroup>
          <ListRow label="Change password" to="/profile/settings/password" />
          <ListRow
            label={logOut.isPending ? 'Logging out…' : 'Log out'}
            onClick={() => logOut.mutate()}
            className="text-rejected"
            trailing={<span />}
          />
        </ListGroup>
        {logOut.isError && <FormMessage>{describeAuthError(logOut.error)}</FormMessage>}
      </main>
    </>
  );
}

function EditProfileForm({ profile }: { profile: Profile }) {
  const update = useUpdateProfile();
  const {
    register,
    handleSubmit,
    formState: { errors, isDirty },
  } = useForm<EditProfileValues, unknown, ReturnType<typeof editProfileSchema.parse>>({
    resolver: zodResolver(editProfileSchema),
    defaultValues: { fullName: profile.full_name, phone: toLocalInput(profile.phone) },
  });

  return (
    <Card as="section" aria-labelledby="details-heading">
      <h2 id="details-heading" className="mb-4 text-heading font-semibold">
        Your details
      </h2>
      <form
        onSubmit={handleSubmit((v) => update.mutate({ full_name: v.fullName, phone: v.phone }))}
        noValidate
        className="flex flex-col gap-5"
      >
        <Input
          label="Full name"
          autoComplete="name"
          error={errors.fullName?.message}
          {...register('fullName')}
        />
        <PhoneInput error={errors.phone?.message} {...register('phone')} />
        {update.isError && (
          <FormMessage>
            {isUniqueViolation(update.error) ? PHONE_TAKEN : describeError(update.error)}
          </FormMessage>
        )}
        {update.isSuccess && !isDirty && <FormMessage tone="success">Saved.</FormMessage>}
        <Button type="submit" fullWidth loading={update.isPending} disabled={!isDirty}>
          Save changes
        </Button>
      </form>
    </Card>
  );
}

function DirectAddSetting({ profile }: { profile: Profile }) {
  const update = useUpdateProfile();
  const allowed = profile.allow_direct_add ?? true;

  return (
    <Card as="section" aria-labelledby="direct-add-heading" className="flex flex-col gap-3">
      <h2 id="direct-add-heading" className="text-heading font-semibold">
        Groups
      </h2>
      <Switch
        label="People can add me directly"
        checked={allowed}
        disabled={update.isPending}
        onChange={(next) => update.mutate({ allow_direct_add: next })}
        hint="When this is on, people you share a group with can add you to other groups. Members of a group can see your phone number and payment accounts."
      />
      {update.isError && <FormMessage>{describeError(update.error)}</FormMessage>}
    </Card>
  );
}

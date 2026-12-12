import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { AppHeader, Button, FormMessage, Input } from '@/components/ui';
import { describeError } from '@/lib/queryClient';
import { useGoBack } from '@/lib/useGoBack';
import { useCreateGroup } from '../hooks';
import { createGroupSchema, type CreateGroupValues } from '../schemas';

/** Figma "Create group" without the friends list (Friends dropped): name only. */
export default function CreateGroupPage() {
  const navigate = useNavigate();
  const goBack = useGoBack('/');
  const create = useCreateGroup();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<CreateGroupValues, unknown, ReturnType<typeof createGroupSchema.parse>>({
    resolver: zodResolver(createGroupSchema),
    defaultValues: { name: '' },
  });

  return (
    <>
      <AppHeader title="Create group" onBack={goBack} />
      <main className="flex flex-1 flex-col px-4 pb-[max(24px,env(safe-area-inset-bottom))]">
        <form
          onSubmit={handleSubmit((v) =>
            create.mutate(v.name, {
              onSuccess: (id) => void navigate(`/groups/${id}/ready`, { replace: true }),
            }),
          )}
          noValidate
          className="flex flex-1 flex-col gap-5"
        >
          <Input
            label="Group name"
            placeholder="e.g. Murree Trip"
            autoFocus
            error={errors.name?.message}
            hint="After creating it you'll get a QR code and ID that friends use to join."
            {...register('name')}
          />
          {create.isError && <FormMessage>{describeError(create.error)}</FormMessage>}
          <Button type="submit" fullWidth loading={create.isPending} className="mt-auto">
            Create group
          </Button>
        </form>
      </main>
    </>
  );
}

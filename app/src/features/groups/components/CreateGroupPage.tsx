import { useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { AppHeader, Button, FormMessage, Input } from '@/components/ui';
import { useMyPeople } from '@/features/people/hooks';
import { useUserId } from '@/features/profile/hooks';
import { describeError } from '@/lib/queryClient';
import { useGoBack } from '@/lib/useGoBack';
import { useCreateGroup, useCreateGroupWithPeople, usePeopleICanAdd } from '../hooks';
import { createGroupSchema, type CreateGroupValues } from '../schemas';
import type { DirectAddStatus } from '../types';
import { PeoplePicker } from './PeoplePicker';

/** Create group with optional direct-add picker from my People list. */
export default function CreateGroupPage() {
  const navigate = useNavigate();
  const goBack = useGoBack('/');
  const me = useUserId();
  const create = useCreateGroup();
  const createWithPeople = useCreateGroupWithPeople();
  const peopleQuery = useMyPeople();
  const canAddQuery = usePeopleICanAdd(null);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<CreateGroupValues, unknown, ReturnType<typeof createGroupSchema.parse>>({
    resolver: zodResolver(createGroupSchema),
    defaultValues: { name: '' },
  });

  const statuses = useMemo(() => {
    const map = new Map<string, DirectAddStatus | string>();
    for (const row of canAddQuery.data ?? []) {
      map.set(row.person_id, row.status);
    }
    return map;
  }, [canAddQuery.data]);

  function togglePerson(personId: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(personId)) next.delete(personId);
      else next.add(personId);
      return next;
    });
  }

  const submitting = create.isPending || createWithPeople.isPending;
  const submitError = createWithPeople.isError
    ? createWithPeople.error
    : create.isError
      ? create.error
      : null;

  function onSubmit(v: ReturnType<typeof createGroupSchema.parse>) {
    const ids = [...selected];
    if (ids.length === 0) {
      // Uses existing create_group(text), so creating a group without people works even before migration.
      create.mutate(v.name, {
        onSuccess: (id) => void navigate(`/groups/${id}/ready`, { replace: true }),
      });
      return;
    }
    createWithPeople.mutate(
      { name: v.name, people: ids },
      {
        onSuccess: (res) =>
          void navigate(`/groups/${res.group_id}/ready`, {
            replace: true,
            state: { addResults: res.results },
          }),
      },
    );
  }

  const peopleFailed = peopleQuery.isError || canAddQuery.isError;
  const peopleLoading = peopleQuery.isPending || canAddQuery.isPending;

  return (
    <>
      <AppHeader title="Create group" onBack={goBack} />
      <main className="flex flex-1 flex-col px-4 pb-[max(24px,env(safe-area-inset-bottom))]">
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-1 flex-col gap-5">
          <Input
            label="Group name"
            placeholder="e.g. Murree Trip"
            autoFocus
            error={errors.name?.message}
            hint="After creating it you'll get a QR code and ID for anyone else to join."
            {...register('name')}
          />

          <section aria-labelledby="add-people-heading" className="flex flex-col gap-2">
            <h2 id="add-people-heading" className="text-heading font-semibold">
              Add people (optional)
            </h2>
            {peopleLoading ? (
              <p className="rounded-control bg-track px-4 py-3 text-small text-muted">
                Loading your People list…
              </p>
            ) : peopleFailed ? (
              <p className="rounded-control bg-track px-4 py-3 text-small text-muted">
                Couldn&apos;t load your People list right now. You can still create the group and
                share the QR code or ID.
              </p>
            ) : (
              <PeoplePicker
                people={peopleQuery.data ?? []}
                statuses={statuses}
                selected={selected}
                onToggle={togglePerson}
                disabled={submitting}
                me={me}
              />
            )}
          </section>

          {submitError && <FormMessage>{describeError(submitError)}</FormMessage>}

          <div className="mt-auto pt-2">
            <Button type="submit" fullWidth loading={submitting}>
              {selected.size > 0 ? `Create group & add ${selected.size}` : 'Create group'}
            </Button>
          </div>
        </form>
      </main>
    </>
  );
}

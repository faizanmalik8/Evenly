import { useNavigate } from 'react-router-dom';
import { Button, FormMessage, Sheet } from '@/components/ui';
import { describeError } from '@/lib/queryClient';
import { useDeleteGroup } from '../hooks';
import type { Group } from '../types';

/**
 * The creator deletes an archived, settled group for everyone (NOTES 2026-12-18).
 * The database refuses unless it is archived and nobody owes anything.
 */
export function DeleteGroupSheet({
  group,
  open,
  onClose,
}: {
  group: Group;
  open: boolean;
  onClose: () => void;
}) {
  const remove = useDeleteGroup(group.id);
  const navigate = useNavigate();
  return (
    <Sheet
      open={open}
      onClose={() => {
        remove.reset();
        onClose();
      }}
      title={`Delete ${group.name}?`}
      description="The group disappears for every member, with its bills, payments and history, and can't be opened again. Each person's share still counts in their My Spending. This cannot be undone."
    >
      {remove.isError && <FormMessage>{describeError(remove.error)}</FormMessage>}
      <Button
        fullWidth
        variant="danger"
        loading={remove.isPending}
        onClick={() =>
          remove.mutate(undefined, { onSuccess: () => void navigate('/', { replace: true }) })
        }
      >
        Delete for everyone
      </Button>
      <Button fullWidth variant="secondary" onClick={onClose}>
        Keep it
      </Button>
    </Sheet>
  );
}

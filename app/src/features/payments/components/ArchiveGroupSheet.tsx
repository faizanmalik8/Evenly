import { Button, FormMessage, Sheet } from '@/components/ui';
import type { Group } from '@/features/groups/types';
import { describeError } from '@/lib/queryClient';
import { useArchiveGroup } from '../hooks';

/** C8: the creator archives a settled group. The database refuses while anything is open. */
export function ArchiveGroupSheet({
  group,
  open,
  onClose,
}: {
  group: Group;
  open: boolean;
  onClose: () => void;
}) {
  const archive = useArchiveGroup(group.id);
  return (
    <Sheet
      open={open}
      onClose={() => {
        archive.reset();
        onClose();
      }}
      title={`Archive ${group.name}?`}
      description="Only when everyone is settled. Bills, payments and history stay readable, but nothing new can be added and the group code stops working. This cannot be undone."
    >
      {archive.isError && <FormMessage>{describeError(archive.error)}</FormMessage>}
      <Button
        fullWidth
        loading={archive.isPending}
        onClick={() => archive.mutate(undefined, { onSuccess: onClose })}
      >
        Archive group
      </Button>
      <Button fullWidth variant="secondary" onClick={onClose}>
        Keep it active
      </Button>
    </Sheet>
  );
}

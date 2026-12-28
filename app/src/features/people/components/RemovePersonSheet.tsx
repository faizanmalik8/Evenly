import { Button, Sheet } from '@/components/ui';

/**
 * Shown only when removing a star or nickname from someone I no longer share a group with
 * would remove them completely from my People list.
 */
export function RemovePersonSheet({
  open,
  personName,
  loading,
  onConfirm,
  onClose,
}: {
  open: boolean;
  personName: string;
  loading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`Remove ${personName}?`}
      description={`You don't share a group with ${personName} anymore. If you remove them, you can't add them back until you share a group again.`}
    >
      <Button fullWidth variant="danger" loading={loading} disabled={loading} onClick={onConfirm}>
        Remove
      </Button>
      <Button fullWidth variant="secondary" disabled={loading} onClick={onClose}>
        Keep
      </Button>
    </Sheet>
  );
}

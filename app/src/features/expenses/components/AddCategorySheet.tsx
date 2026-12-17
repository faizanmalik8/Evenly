import { useState } from 'react';
import { Button, FormMessage, Input, Sheet } from '@/components/ui';
import { describeError } from '@/lib/queryClient';
import { useAddCategory } from '../hooks';

/** Adds one of my own categories (used by group bills and personal expenses). */
export function AddCategorySheet({
  open,
  me,
  onClose,
  onAdded,
}: {
  open: boolean;
  me: string;
  onClose: () => void;
  onAdded: (id: string) => void;
}) {
  const add = useAddCategory(me);
  const [name, setName] = useState('');
  const clean = name.trim();
  const tooLong = clean.length > 30;

  return (
    <Sheet
      open={open}
      onClose={() => {
        add.reset();
        setName('');
        onClose();
      }}
      title="New category"
      description="Only you see it in your list. Members of a group see it on expenses that use it."
    >
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!clean || tooLong) return;
          add.mutate(clean, {
            onSuccess: (id) => {
              setName('');
              onAdded(id);
            },
          });
        }}
      >
        <Input
          label="Name"
          placeholder="e.g. Biryani"
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={tooLong ? 'Use at most 30 characters' : undefined}
        />
        {add.isError && <FormMessage>{describeError(add.error)}</FormMessage>}
        <Button type="submit" fullWidth loading={add.isPending} disabled={!clean || tooLong}>
          Add category
        </Button>
      </form>
    </Sheet>
  );
}

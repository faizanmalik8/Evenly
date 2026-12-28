import { useState } from 'react';
import { Button, FormMessage, Input, Sheet } from '@/components/ui';
import { describeError } from '@/lib/queryClient';
import { useSetNickname } from '../hooks';
import {
  cleanNickname,
  hasDuplicateNickname,
  nicknameProblem,
  wouldRemoveUnsavedPerson,
} from '../people';
import type { Person } from '../types';

/**
 * Sheet to add, edit or clear a private nickname on /people/:userId.
 * Warns (but still allows saving) if another person already has the same nickname.
 * Confirms before removing the last saved marker on someone I no longer share a group with.
 */
export function NicknameSheet({
  open,
  onClose,
  personId,
  realName,
  currentNickname,
  person,
  people,
}: {
  open: boolean;
  onClose: () => void;
  personId: string;
  realName: string;
  currentNickname: string | null;
  person: Pick<Person, 'shares_group' | 'is_favorite' | 'nickname'> | null;
  people: readonly Person[];
}) {
  const save = useSetNickname();
  const [value, setValue] = useState(currentNickname ?? '');
  const [confirmRemove, setConfirmRemove] = useState(false);

  const problem = nicknameProblem(value);
  const cleaned = cleanNickname(value);
  const duplicate = hasDuplicateNickname(people, personId, cleaned);

  function close() {
    save.reset();
    setConfirmRemove(false);
    onClose();
  }

  function doSave() {
    save.mutate(
      { personId, nickname: value },
      {
        onSuccess: () => {
          setConfirmRemove(false);
          onClose();
        },
      },
    );
  }

  function submit() {
    if (problem) return;
    if (person && wouldRemoveUnsavedPerson(person, { nickname: cleaned })) {
      setConfirmRemove(true);
      return;
    }
    doSave();
  }

  if (confirmRemove) {
    return (
      <Sheet
        open={open}
        onClose={close}
        title={`Remove ${realName}?`}
        description={`You don't share a group with ${realName} anymore. If you remove them, you can't add them back until you share a group again.`}
      >
        {save.isError && <FormMessage>{describeError(save.error)}</FormMessage>}
        <Button
          fullWidth
          variant="danger"
          loading={save.isPending}
          disabled={save.isPending}
          onClick={doSave}
        >
          Remove
        </Button>
        <Button
          fullWidth
          variant="secondary"
          disabled={save.isPending}
          onClick={() => setConfirmRemove(false)}
        >
          Keep
        </Button>
      </Sheet>
    );
  }

  return (
    <Sheet
      open={open}
      onClose={close}
      title={currentNickname ? 'Edit nickname' : 'Add nickname'}
      description={`For ${realName}. Leave it empty to remove the nickname.`}
    >
      <Input
        label="Nickname"
        placeholder="e.g. Ali Office"
        maxLength={40}
        value={value}
        error={problem ?? undefined}
        hint="Only you can see this."
        onChange={(e) => {
          setValue(e.target.value);
          save.reset();
        }}
      />
      {duplicate && !problem && (
        <p className="rounded-control bg-waiting-bg px-4 py-2.5 text-small text-waiting">
          You already use this nickname for someone else. You can still save it.
        </p>
      )}
      {save.isError && <FormMessage>{describeError(save.error)}</FormMessage>}
      <Button
        fullWidth
        loading={save.isPending}
        disabled={save.isPending || !!problem}
        onClick={submit}
      >
        Save nickname
      </Button>
    </Sheet>
  );
}

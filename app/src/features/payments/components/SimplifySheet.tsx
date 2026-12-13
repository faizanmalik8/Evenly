import { Button, ListGroup, Sheet } from '@/components/ui';
import { InfoNote } from '@/features/expenses/components/parts';
import { formatRs } from '@/lib/money';
import { currentPaymentCount, simplifyPairs } from '../simplify';
import type { PairBalance } from '../types';
import { PersonAvatar } from './parts';

/**
 * E6 "Simplify" (Figma "Simplify preview"): the fewest payments that would settle the group.
 * Preview only (NOTES 2026-12-13): balances and the Pay buttons don't change.
 */
export function SimplifySheet({
  open,
  onClose,
  pairs,
  name,
  me,
}: {
  open: boolean;
  onClose: () => void;
  pairs: PairBalance[];
  name: (userId: string) => string;
  me: string;
}) {
  const transfers = simplifyPairs(pairs);
  const now = currentPaymentCount(pairs);
  const fewer = transfers.length < now;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Simplify payments"
      description={
        fewer
          ? `${now} payments settle the group today. These ${transfers.length} would settle it too.`
          : 'The group is already as simple as it can be.'
      }
    >
      {transfers.length > 0 && (
        <ListGroup>
          {transfers.map((t) => (
            <div key={`${t.from}-${t.to}`} className="flex items-center gap-3 px-4 py-3">
              <PersonAvatar id={t.from} name={name(t.from)} />
              <p className="min-w-0 flex-1 text-body">
                <span className="font-semibold">{name(t.from)}</span>{' '}
                {t.from === me ? 'pay' : 'pays'}{' '}
                <span className="font-semibold">{t.to === me ? 'you' : name(t.to)}</span>
              </p>
              <span className="shrink-0 text-body font-semibold tabular-nums">
                {formatRs(t.amount)}
              </span>
            </div>
          ))}
        </ListGroup>
      )}
      <InfoNote>
        This is a preview only. Nothing changes: balances and the Pay buttons still follow who paid
        each bill.
      </InfoNote>
      <Button fullWidth variant="secondary" onClick={onClose}>
        Close
      </Button>
    </Sheet>
  );
}

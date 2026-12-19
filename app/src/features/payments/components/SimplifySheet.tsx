import { Button, ListGroup, Sheet } from '@/components/ui';
import { InfoNote } from '@/features/expenses/components/parts';
import { formatRs } from '@/lib/money';
import type { GroupSummary } from '../types';
import { PersonAvatar } from './parts';

/**
 * E6 "Simplify" (Figma "Simplify preview"): the fewest payments that would settle the group.
 * The server works it out for the whole group and returns only the steps that include me
 * (NOTES 2026-12-19). Preview only (NOTES 2026-12-13): balances and the Pay buttons don't change.
 */
export function SimplifySheet({
  open,
  onClose,
  summary,
  name,
  me,
}: {
  open: boolean;
  onClose: () => void;
  summary: GroupSummary;
  name: (userId: string) => string;
  me: string;
}) {
  const { open_pairs: now, step_count: steps, my_steps: mine } = summary;
  const fewer = steps < now;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Simplify payments"
      description={
        fewer
          ? `${now} payments settle the group today. ${steps} would settle it too. Your part:`
          : 'The group is already as simple as it can be. Your part:'
      }
    >
      {mine.length > 0 ? (
        <ListGroup>
          {mine.map((t) => {
            const other = t.from === me ? t.to : t.from;
            return (
              <div key={`${t.from}-${t.to}`} className="flex items-center gap-3 px-4 py-3">
                <PersonAvatar id={other} name={name(other)} />
                <p className="min-w-0 flex-1 text-body">
                  {t.from === me ? (
                    <>
                      You pay <span className="font-semibold">{name(t.to)}</span>
                    </>
                  ) : (
                    <>
                      <span className="font-semibold">{name(t.from)}</span> pays you
                    </>
                  )}
                </p>
                <span className="shrink-0 text-body font-semibold tabular-nums">
                  {formatRs(t.amount)}
                </span>
              </div>
            );
          })}
        </ListGroup>
      ) : (
        <p className="text-small text-muted">You don't pay or get anything in this plan.</p>
      )}
      <InfoNote>
        This is a preview only. Nothing changes: balances and the Pay buttons still follow who paid
        each bill. You see only the payments you are part of.
      </InfoNote>
      <Button fullWidth variant="secondary" onClick={onClose}>
        Close
      </Button>
    </Sheet>
  );
}

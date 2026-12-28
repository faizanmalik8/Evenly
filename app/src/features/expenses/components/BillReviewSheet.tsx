import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, FormMessage, Input, Sheet } from '@/components/ui';
import type { Group } from '@/features/groups/types';
import { formatRs } from '@/lib/money';
import { describeError } from '@/lib/queryClient';
import { usePreviewBillReview, useRequestBillReview } from '../hooks';
import { buildShareComparison, type ShareComparison } from '../review';
import type { Expense, ExpenseSnapshot } from '../types';

/**
 * Displays every participant's old share -> new share and the total.
 * Used both before sending a bill review request and on the funder's approval card
 * for all edit requests.
 */
export function ShareComparisonTable({
  comparison,
  nameOf,
}: {
  comparison: ShareComparison;
  nameOf: (userId: string) => string;
}) {
  return (
    <div className="overflow-hidden rounded-control border border-line bg-card">
      <table className="w-full border-collapse text-small">
        <thead>
          <tr className="border-b border-line bg-bg text-left text-caption font-semibold text-muted">
            <th className="px-3 py-2">Person</th>
            <th className="px-3 py-2 text-right">Old</th>
            <th className="px-3 py-2 text-right">New</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {comparison.rows.map((row) => (
            <tr key={row.userId}>
              <td className="max-w-[140px] truncate px-3 py-2 font-medium text-ink">
                {nameOf(row.userId)}
              </td>
              <td className="px-3 py-2 text-right whitespace-nowrap text-muted">
                {row.oldShare === null ? '—' : formatRs(row.oldShare)}
              </td>
              <td className="px-3 py-2 text-right font-semibold whitespace-nowrap text-ink">
                {row.newShare === null ? 'Removed' : formatRs(row.newShare)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-line bg-bg font-semibold text-ink">
            <td className="px-3 py-2">Total</td>
            <td className="px-3 py-2 text-right whitespace-nowrap text-muted">
              {formatRs(comparison.oldTotal)}
            </td>
            <td className="px-3 py-2 text-right whitespace-nowrap">
              {formatRs(comparison.newTotal)}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

type Step = 'menu' | 'not_on_bill' | 'wrong_share';

/**
 * "Something wrong?" sheet for non-funder participants on an open bill.
 * Offers:
 *   1. I'm not part of this bill
 *   2. My share is wrong (hidden for by-item bills)
 *   3. Smaller link: Edit the full bill
 * Calls preview_bill_review() on the server before showing the old -> new share table.
 */
export function BillReviewSheet({
  open,
  onClose,
  onSent,
  group,
  expense,
  me,
  nameOf,
}: {
  open: boolean;
  onClose: () => void;
  onSent: () => void;
  group: Group;
  expense: Expense;
  me: string;
  nameOf: (userId: string) => string;
}) {
  const [step, setStep] = useState<Step>('menu');
  const [amountInput, setAmountInput] = useState('');
  const [reason, setReason] = useState('');
  const [proposal, setProposal] = useState<ExpenseSnapshot | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);

  const preview = usePreviewBillReview(expense.id);
  const request = useRequestBillReview(expense.id);

  const hasExtras = expense.tax_amount + expense.service_charge + expense.tip_amount > 0;
  const comparison = proposal ? buildShareComparison(expense, proposal) : null;
  const myNewShare = comparison?.rows.find((r) => r.userId === me)?.newShare ?? null;

  function resetAndClose() {
    setStep('menu');
    setAmountInput('');
    setReason('');
    setProposal(null);
    setInputError(null);
    preview.reset();
    request.reset();
    onClose();
  }

  function backToMenu() {
    setStep('menu');
    setProposal(null);
    setInputError(null);
    preview.reset();
    request.reset();
  }

  async function openNotOnBill() {
    setStep('not_on_bill');
    setProposal(null);
    setInputError(null);
    preview.reset();
    request.reset();
    try {
      const snap = await preview.mutateAsync({ type: 'not_on_bill' });
      setProposal(snap);
    } catch {
      // shown from preview.isError
    }
  }

  async function fetchWrongSharePreview() {
    setInputError(null);
    setProposal(null);
    request.reset();
    const cleaned = amountInput.replace(/,/g, '').trim();
    if (!/^\d+$/.test(cleaned)) {
      setInputError('Enter a whole rupee amount.');
      return;
    }
    const parsed = Number(cleaned);
    if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > expense.subtotal) {
      setInputError(`Enter an amount between Rs 1 and ${formatRs(expense.subtotal)}.`);
      return;
    }
    try {
      const snap = await preview.mutateAsync({ type: 'wrong_share', amount: parsed });
      setProposal(snap);
    } catch {
      // shown from preview.isError
    }
  }

  async function submitReview() {
    const cleanReason = reason.trim() || null;
    if (step === 'not_on_bill') {
      try {
        await request.mutateAsync({ type: 'not_on_bill', reason: cleanReason });
        resetAndClose();
        onSent();
      } catch {
        // shown from request.isError
      }
      return;
    }
    if (step === 'wrong_share') {
      const parsed = Number(amountInput.replace(/,/g, '').trim());
      try {
        await request.mutateAsync({ type: 'wrong_share', amount: parsed, reason: cleanReason });
        resetAndClose();
        onSent();
      } catch {
        // shown from request.isError
      }
    }
  }

  const title =
    step === 'menu'
      ? 'Something wrong with this bill?'
      : step === 'not_on_bill'
        ? "I'm not part of this bill"
        : 'My share is wrong';

  return (
    <Sheet open={open} onClose={resetAndClose} title={title}>
      {step === 'menu' && (
        <div className="flex flex-col gap-3">
          <Button type="button" fullWidth variant="secondary" onClick={() => void openNotOnBill()}>
            I&apos;m not part of this bill
          </Button>
          {expense.split !== 'by_item' && (
            <Button
              type="button"
              fullWidth
              variant="secondary"
              onClick={() => {
                setStep('wrong_share');
                setProposal(null);
                setInputError(null);
                preview.reset();
                request.reset();
              }}
            >
              My share is wrong
            </Button>
          )}
          <Link
            to={`/groups/${group.id}/expenses/${expense.id}/edit`}
            onClick={resetAndClose}
            className="mx-auto mt-1 inline-flex min-h-11 items-center px-3 text-small font-semibold text-primary hover:underline"
          >
            Edit the full bill
          </Link>
        </div>
      )}

      {step === 'not_on_bill' && (
        <div className="flex flex-col gap-4">
          {preview.isPending && (
            <p className="rounded-control bg-track px-4 py-3 text-small text-muted">
              Calculating the new shares…
            </p>
          )}
          {preview.isError && <FormMessage>{describeError(preview.error)}</FormMessage>}
          {comparison && (
            <>
              <p className="text-small text-muted">
                Here is how everyone&apos;s share will change if the funder approves:
              </p>
              <ShareComparisonTable comparison={comparison} nameOf={nameOf} />
              <Input
                label="Reason (optional)"
                placeholder="e.g. I wasn't there"
                maxLength={200}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                disabled={request.isPending}
                hint="Everyone in this group can see your reason."
              />
              {request.isError && <FormMessage>{describeError(request.error)}</FormMessage>}
              <Button
                type="button"
                fullWidth
                loading={request.isPending}
                disabled={request.isPending}
                onClick={() => void submitReview()}
              >
                Send request
              </Button>
            </>
          )}
          <Button
            type="button"
            fullWidth
            variant="secondary"
            disabled={request.isPending}
            onClick={backToMenu}
          >
            Back
          </Button>
        </div>
      )}

      {step === 'wrong_share' && (
        <div className="flex flex-col gap-4">
          <Input
            label={hasExtras ? 'My amount before tax, service charge and tip' : 'My correct share'}
            inputMode="numeric"
            placeholder={`1 to ${expense.subtotal}`}
            value={amountInput}
            onChange={(e) => {
              setAmountInput(e.target.value);
              setProposal(null);
              setInputError(null);
              preview.reset();
            }}
            disabled={preview.isPending || request.isPending}
            error={inputError ?? undefined}
          />
          {!comparison && (
            <Button
              type="button"
              fullWidth
              variant="secondary"
              loading={preview.isPending}
              disabled={preview.isPending || !amountInput.trim()}
              onClick={() => void fetchWrongSharePreview()}
            >
              Preview new shares
            </Button>
          )}
          {preview.isError && <FormMessage>{describeError(preview.error)}</FormMessage>}
          {comparison && (
            <>
              {myNewShare !== null && (
                <p className="rounded-control bg-primary-tint px-3.5 py-2.5 text-small font-medium text-primary">
                  Your final share will be {formatRs(myNewShare)}
                  {hasExtras ? ' (including tax, service charge and tip)' : ''}.
                </p>
              )}
              <ShareComparisonTable comparison={comparison} nameOf={nameOf} />
              <Input
                label="Reason (optional)"
                placeholder="e.g. I only had tea"
                maxLength={200}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                disabled={request.isPending}
                hint="Everyone in this group can see your reason."
              />
              {request.isError && <FormMessage>{describeError(request.error)}</FormMessage>}
              <Button
                type="button"
                fullWidth
                loading={request.isPending}
                disabled={request.isPending}
                onClick={() => void submitReview()}
              >
                Send request
              </Button>
            </>
          )}
          <Button
            type="button"
            fullWidth
            variant="secondary"
            disabled={request.isPending}
            onClick={backToMenu}
          >
            Back
          </Button>
        </div>
      )}
    </Sheet>
  );
}

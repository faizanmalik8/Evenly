import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AppHeader,
  Button,
  EmptyState,
  FormMessage,
  Icon,
  IconButton,
  QueryBoundary,
  Sheet,
} from '@/components/ui';
import { describeError } from '@/lib/queryClient';
import { useGoBack } from '@/lib/useGoBack';
import { useDeletePaymentMethod, usePaymentMethods, useSetDefaultPaymentMethod } from '../hooks';
import { maskAccountNumber } from '../schemas';
import type { PaymentMethod } from '../types';
import { MethodIcon } from './MethodIcon';

/** Figma "Payment methods": list card, Default tag, masked numbers, ⋮ menu, floating Add button. */
export default function PaymentMethodsPage() {
  const methods = usePaymentMethods();
  const goBack = useGoBack('/profile');
  const [selected, setSelected] = useState<PaymentMethod | null>(null);

  return (
    <>
      <AppHeader title="Payment methods" onBack={goBack} />
      <main className="flex flex-1 flex-col gap-3 px-4 pb-28">
        <p className="text-small text-muted">Friends see these when they owe you money.</p>
        <QueryBoundary
          query={methods}
          loadingLabel="Loading your payment methods…"
          errorTitle="Couldn't load your payment methods"
          isEmpty={(list) => list.length === 0}
          empty={
            <EmptyState
              icon="wallet"
              title="No payment methods yet"
              description="Add your bank account, Raast ID, JazzCash or Easypaisa so friends know where to pay you."
              actions={
                <Link
                  to="/profile/payment-methods/new"
                  className="inline-flex h-[52px] w-full items-center justify-center gap-2 rounded-control bg-primary px-5 text-button font-semibold text-white"
                >
                  <Icon name="add" size={20} />
                  Add payment method
                </Link>
              }
            />
          }
        >
          {(list) => (
            <ul className="overflow-hidden rounded-card border border-line bg-card shadow-card [&>*+*]:border-t [&>*+*]:border-line">
              {list.map((m) => (
                <li key={m.id} className="flex items-center gap-3 py-3 pr-2 pl-4">
                  <MethodIcon type={m.type} />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2">
                      <span className="truncate text-heading font-semibold">{m.title}</span>
                      {m.is_default && (
                        <span className="shrink-0 rounded-full bg-primary-tint px-2 py-0.5 text-caption font-semibold text-primary">
                          Default
                        </span>
                      )}
                    </p>
                    <p className="font-mono text-label tracking-wide text-muted">
                      {maskAccountNumber(m.account_number)}
                    </p>
                  </div>
                  <IconButton
                    icon="moreVert"
                    label={`Options for ${m.title}`}
                    onClick={() => setSelected(m)}
                    className="border-0 bg-transparent"
                  />
                </li>
              ))}
            </ul>
          )}
        </QueryBoundary>
      </main>
      {methods.data && methods.data.length > 0 && (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 mx-auto flex max-w-app justify-end px-4 pb-[max(24px,env(safe-area-inset-bottom))]">
          <Link
            to="/profile/payment-methods/new"
            className="pointer-events-auto inline-flex h-14 items-center gap-2 rounded-full bg-primary px-6 text-button font-semibold text-white shadow-card"
          >
            <Icon name="add" size={20} />
            Add method
          </Link>
        </div>
      )}
      <MethodOptionsSheet method={selected} onClose={() => setSelected(null)} />
    </>
  );
}

function MethodOptionsSheet({
  method,
  onClose,
}: {
  method: PaymentMethod | null;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const setDefault = useSetDefaultPaymentMethod();
  const remove = useDeletePaymentMethod();
  const [confirmDelete, setConfirmDelete] = useState(false);

  function close() {
    setConfirmDelete(false);
    setDefault.reset();
    remove.reset();
    onClose();
  }

  if (!method) return null;

  if (confirmDelete) {
    return (
      <Sheet
        open
        onClose={close}
        title={`Delete ${method.title}?`}
        description={
          method.is_default
            ? "This can't be undone. Your oldest other method becomes the default."
            : "This can't be undone."
        }
      >
        {remove.isError && <FormMessage>{describeError(remove.error)}</FormMessage>}
        <Button
          fullWidth
          className="bg-rejected text-white hover:bg-rejected/90"
          loading={remove.isPending}
          onClick={() => remove.mutate(method.id, { onSuccess: close })}
        >
          Delete
        </Button>
        <Button fullWidth variant="secondary" onClick={close}>
          Cancel
        </Button>
      </Sheet>
    );
  }

  return (
    <Sheet open onClose={close} title={method.title}>
      {setDefault.isError && <FormMessage>{describeError(setDefault.error)}</FormMessage>}
      <Button
        fullWidth
        variant="secondary"
        onClick={() => {
          close();
          void navigate(`/profile/payment-methods/${method.id}/edit`);
        }}
      >
        Edit
      </Button>
      {!method.is_default && (
        <Button
          fullWidth
          variant="secondary"
          loading={setDefault.isPending}
          onClick={() => setDefault.mutate(method.id, { onSuccess: close })}
        >
          Set as default
        </Button>
      )}
      <Button
        fullWidth
        variant="secondary"
        className="text-rejected"
        onClick={() => setConfirmDelete(true)}
      >
        Delete
      </Button>
    </Sheet>
  );
}

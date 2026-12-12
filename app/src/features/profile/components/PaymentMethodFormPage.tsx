import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { useParams } from 'react-router-dom';
import {
  AppHeader,
  Button,
  ChoiceChips,
  EmptyState,
  FormMessage,
  Input,
  QueryBoundary,
  Switch,
} from '@/components/ui';
import { describeError } from '@/lib/queryClient';
import { useGoBack } from '@/lib/useGoBack';
import { usePaymentMethods, useSavePaymentMethod } from '../hooks';
import {
  isWalletType,
  MAX_ACCOUNT_NUMBER,
  paymentMethodSchema,
  paymentMethodTypes,
  type PaymentMethodValues,
} from '../schemas';
import type { PaymentMethod } from '../types';

/** Figma "Add payment method"; the same form edits an existing method (/:id/edit). */
export default function PaymentMethodFormPage() {
  const { id } = useParams();
  const methods = usePaymentMethods();
  const goBack = useGoBack('/profile/payment-methods');

  return (
    <>
      <AppHeader title={id ? 'Edit payment method' : 'Add payment method'} onBack={goBack} />
      <main className="px-4 pb-8">
        <QueryBoundary
          query={methods}
          loadingLabel="Loading…"
          errorTitle="Couldn't load your payment methods"
        >
          {(list) => {
            if (!id)
              return <MethodForm existing={null} isFirst={list.length === 0} onDone={goBack} />;
            const existing = list.find((m) => m.id === id);
            return existing ? (
              <MethodForm existing={existing} isFirst={false} onDone={goBack} />
            ) : (
              <EmptyState
                icon="wallet"
                title="Payment method not found"
                description="It may have been deleted."
                actions={
                  <Button fullWidth variant="secondary" onClick={goBack}>
                    Back to payment methods
                  </Button>
                }
              />
            );
          }}
        </QueryBoundary>
      </main>
    </>
  );
}

const titlePlaceholder: Record<PaymentMethodValues['type'], string> = {
  bank: 'e.g. Meezan Bank',
  raast: 'e.g. Raast ID',
  jazzcash: 'e.g. JazzCash',
  easypaisa: 'e.g. Easypaisa',
  other: 'e.g. SadaPay',
};

function MethodForm({
  existing,
  isFirst,
  onDone,
}: {
  existing: PaymentMethod | null;
  isFirst: boolean;
  onDone: () => void;
}) {
  const save = useSavePaymentMethod(existing?.id);
  const lockedDefault = isFirst || Boolean(existing?.is_default);
  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<PaymentMethodValues, unknown, ReturnType<typeof paymentMethodSchema.parse>>({
    resolver: zodResolver(paymentMethodSchema),
    defaultValues: existing
      ? {
          type: existing.type,
          title: existing.title,
          accountHolder: existing.account_holder,
          accountNumber: existing.account_number,
          isDefault: existing.is_default,
        }
      : { type: 'bank', title: '', accountHolder: '', accountNumber: '', isDefault: isFirst },
  });
  const type = useWatch({ control, name: 'type' });
  const wallet = isWalletType(type);

  return (
    <form
      onSubmit={handleSubmit((v) => save.mutate(v, { onSuccess: onDone }))}
      noValidate
      className="flex flex-col gap-5"
    >
      <Controller
        control={control}
        name="type"
        render={({ field }) => (
          <ChoiceChips
            label="Type"
            options={paymentMethodTypes}
            value={field.value}
            onChange={field.onChange}
          />
        )}
      />
      <Input
        label="Title"
        placeholder={titlePlaceholder[type]}
        error={errors.title?.message}
        {...register('title')}
      />
      <Input
        label="Account holder name"
        autoComplete="name"
        error={errors.accountHolder?.message}
        {...register('accountHolder')}
      />
      <Input
        label={wallet ? 'Mobile number' : type === 'raast' ? 'Raast ID' : 'Account number / IBAN'}
        inputMode={wallet ? 'tel' : 'text'}
        autoCapitalize="characters"
        maxLength={MAX_ACCOUNT_NUMBER + 6}
        placeholder={wallet ? '03001234567' : undefined}
        hint={wallet ? 'The number this wallet is registered to' : undefined}
        error={errors.accountNumber?.message}
        {...register('accountNumber')}
      />
      <Controller
        control={control}
        name="isDefault"
        render={({ field }) => (
          <Switch
            label="Set as default"
            checked={field.value}
            onChange={field.onChange}
            disabled={lockedDefault}
            hint={
              isFirst
                ? 'Your first payment method is your default.'
                : existing?.is_default
                  ? 'To change the default, set another method as default.'
                  : undefined
            }
          />
        )}
      />
      {save.isError && <FormMessage>{describeError(save.error)}</FormMessage>}
      <Button type="submit" fullWidth loading={save.isPending}>
        Save
      </Button>
    </form>
  );
}

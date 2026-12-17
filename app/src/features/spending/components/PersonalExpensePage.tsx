import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useParams } from 'react-router-dom';
import {
  AppHeader,
  Button,
  ChoiceChips,
  EmptyState,
  FormMessage,
  Input,
  QueryBoundary,
  Sheet,
} from '@/components/ui';
import { AddCategorySheet } from '@/features/expenses/components/AddCategorySheet';
import { todayLocal } from '@/features/expenses/draft';
import { useMyCategories } from '@/features/expenses/hooks';
import { useUserId } from '@/features/profile/hooks';
import { describeError } from '@/lib/queryClient';
import { useGoBack } from '@/lib/useGoBack';
import { useDeletePersonalExpense, usePersonalExpense, useSavePersonalExpense } from '../hooks';
import { personalExpenseSchema, type PersonalExpenseValues } from '../schema';
import type { PersonalExpense } from '../types';

/**
 * A personal expense (NOTES 2026-12-18): my own spending outside any group, added to My Spending.
 * Only I see it. /spending/new adds one; /spending/:id/edit changes or deletes it.
 */
export default function PersonalExpensePage() {
  const { id } = useParams();
  const goBack = useGoBack('/spending');
  const existing = usePersonalExpense(id);

  return (
    <>
      <AppHeader title={id ? 'Edit expense' : 'Add expense'} onBack={goBack} />
      <main className="px-4 pb-8">
        {id ? (
          <QueryBoundary
            query={existing}
            loadingLabel="Loading the expense…"
            errorTitle="Couldn't load the expense"
          >
            {(row) =>
              row ? (
                <ExpenseForm existing={row} onDone={goBack} />
              ) : (
                <EmptyState
                  icon="wallet"
                  title="Expense not found"
                  description="It may have been deleted."
                  actions={
                    <Button fullWidth variant="secondary" onClick={goBack}>
                      Back to My Spending
                    </Button>
                  }
                />
              )
            }
          </QueryBoundary>
        ) : (
          <ExpenseForm existing={null} onDone={goBack} />
        )}
      </main>
    </>
  );
}

function ExpenseForm({
  existing,
  onDone,
}: {
  existing: PersonalExpense | null;
  onDone: () => void;
}) {
  const me = useUserId();
  const categories = useMyCategories(me);
  const save = useSavePersonalExpense(existing?.id);
  const [sheet, setSheet] = useState<'category' | 'delete' | null>(null);
  const {
    register,
    handleSubmit,
    control,
    setValue,
    formState: { errors },
  } = useForm<PersonalExpenseValues, unknown, ReturnType<typeof personalExpenseSchema.parse>>({
    resolver: zodResolver(personalExpenseSchema),
    defaultValues: existing
      ? {
          title: existing.title,
          amount: String(existing.amount),
          categoryId: existing.category_id ?? '',
          date: existing.expense_date,
          note: existing.note ?? '',
        }
      : { title: '', amount: '', categoryId: '', date: todayLocal(), note: '' },
  });

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={handleSubmit((v) =>
        save.mutate(
          {
            title: v.title,
            amount: v.amount,
            category_id: v.categoryId || null,
            expense_date: v.date,
            note: v.note || null,
          },
          { onSuccess: onDone },
        ),
      )}
    >
      <p className="text-small text-muted">
        Something you paid for yourself, outside any group. Only you see it, and it is added to your
        My Spending total.
      </p>
      <Input
        label="Amount"
        prefix="Rs"
        inputMode="numeric"
        autoComplete="off"
        placeholder="0"
        hint="Whole rupees"
        error={errors.amount?.message}
        {...register('amount')}
      />
      <Input
        label="Name"
        placeholder="e.g. Groceries"
        maxLength={80}
        error={errors.title?.message}
        {...register('title')}
      />
      <QueryBoundary
        query={categories}
        loadingLabel="Loading categories…"
        errorTitle="Couldn't load categories"
      >
        {(list) => (
          <div className="flex flex-col gap-2">
            <Controller
              control={control}
              name="categoryId"
              render={({ field }) => (
                <ChoiceChips
                  label="Category"
                  options={list.map((c) => ({ value: c.id, label: c.name }))}
                  value={field.value}
                  onChange={field.onChange}
                />
              )}
            />
            <button
              type="button"
              onClick={() => setSheet('category')}
              className="min-h-11 self-start rounded-full border border-dashed border-primary px-4 text-small font-medium text-primary"
            >
              + Add new
            </button>
          </div>
        )}
      </QueryBoundary>
      <Input
        label="Date"
        type="date"
        max={todayLocal()}
        error={errors.date?.message}
        {...register('date')}
      />
      <Input
        label="Description (optional)"
        placeholder="e.g. Weekly shopping at Imtiaz"
        maxLength={200}
        error={errors.note?.message}
        {...register('note')}
      />
      {save.isError && <FormMessage>{describeError(save.error)}</FormMessage>}
      <Button type="submit" fullWidth loading={save.isPending}>
        {existing ? 'Save changes' : 'Save expense'}
      </Button>
      {existing && (
        <button
          type="button"
          onClick={() => setSheet('delete')}
          className="mx-auto min-h-12 px-6 text-body font-semibold text-rejected"
        >
          Delete expense
        </button>
      )}
      <AddCategorySheet
        open={sheet === 'category'}
        me={me}
        onClose={() => setSheet(null)}
        onAdded={(categoryId) => {
          setValue('categoryId', categoryId);
          setSheet(null);
        }}
      />
      {existing && (
        <DeleteSheet
          expense={existing}
          open={sheet === 'delete'}
          onClose={() => setSheet(null)}
          onDeleted={onDone}
        />
      )}
    </form>
  );
}

function DeleteSheet({
  expense,
  open,
  onClose,
  onDeleted,
}: {
  expense: PersonalExpense;
  open: boolean;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const remove = useDeletePersonalExpense(expense.id);
  return (
    <Sheet
      open={open}
      onClose={() => {
        remove.reset();
        onClose();
      }}
      title={`Delete ${expense.title}?`}
      description="It is taken off your My Spending total. This cannot be undone."
    >
      {remove.isError && <FormMessage>{describeError(remove.error)}</FormMessage>}
      <Button
        fullWidth
        variant="danger"
        loading={remove.isPending}
        onClick={() => remove.mutate(undefined, { onSuccess: onDeleted })}
      >
        Delete expense
      </Button>
      <Button fullWidth variant="secondary" onClick={onClose}>
        Keep it
      </Button>
    </Sheet>
  );
}

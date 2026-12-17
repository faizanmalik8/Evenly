import { Link, useSearchParams } from 'react-router-dom';
import { Card, EmptyState, Icon, IconButton, QueryBoundary } from '@/components/ui';
import { CategoryIcon, ListCard } from '@/features/expenses/components/parts';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/dates';
import { formatRs } from '@/lib/money';
import { useMySpending } from '../hooks';
import {
  addMonths,
  byCategory,
  comparison,
  currentMonth,
  inMonth,
  lastMonths,
  longMonth,
  monthLabel,
  shortMonth,
  total,
  totalsByMonth,
  type CategoryTotal,
} from '../spending';
import type { MonthKey, SpendingRow } from '../types';

const MONTHS_SHOWN = 6;

/**
 * Figma "My Spending" (G1-G4): my share of bills across all groups for a month, by category,
 * against the last 6 months, and the bills behind it. Tap a month bar or a category to see
 * those bills. Month and category live in the address (?month=2026-12&category=...), so Back works.
 */
export default function SpendingPage() {
  const [params, setParams] = useSearchParams();
  const now = currentMonth();
  const asked = params.get('month') ?? '';
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) && asked <= now ? asked : now;
  const category = params.get('category');
  const months = lastMonths(month, MONTHS_SHOWN);
  const spending = useMySpending(months[0] ?? month, month);

  const go = (next: { month?: MonthKey; category?: string | null }) => {
    const p = new URLSearchParams();
    const m = next.month ?? month;
    if (m !== now) p.set('month', m);
    const c = next.category === undefined ? category : next.category;
    if (c) p.set('category', c);
    setParams(p, { replace: true });
  };

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-3 px-4 pt-5 pb-3">
        <h1 className="text-display font-bold">My Spending</h1>
        <div className="flex items-center gap-1 rounded-full border border-line bg-card p-1">
          <IconButton
            icon="chevronRight"
            label="Previous month"
            className="size-9 rotate-180 border-0"
            onClick={() => go({ month: addMonths(month, -1), category: null })}
          />
          <span className="min-w-28 text-center text-small font-semibold" aria-live="polite">
            {monthLabel(month)}
          </span>
          <IconButton
            icon="chevronRight"
            label="Next month"
            className="size-9 border-0 disabled:opacity-30"
            disabled={month >= now}
            onClick={() => go({ month: addMonths(month, 1), category: null })}
          />
        </div>
      </header>
      <main className="flex flex-col gap-4 px-4 pb-8">
        <QueryBoundary
          query={spending}
          loadingLabel="Adding up your spending…"
          errorTitle="Couldn't load your spending"
        >
          {(rows) => (
            <Spending
              rows={rows}
              month={month}
              months={months}
              category={category}
              onMonth={(m) => go({ month: m, category: null })}
              onCategory={(c) => go({ category: c })}
            />
          )}
        </QueryBoundary>
      </main>
    </>
  );
}

function Spending({
  rows,
  month,
  months,
  category,
  onMonth,
  onCategory,
}: {
  rows: SpendingRow[];
  month: MonthKey;
  months: MonthKey[];
  category: string | null;
  onMonth: (m: MonthKey) => void;
  onCategory: (c: string | null) => void;
}) {
  const thisMonth = inMonth(rows, month);
  const sum = total(thisMonth);
  const totals = totalsByMonth(rows, months);
  const previous = totals.at(-2) ?? 0;
  const compare = comparison(sum, previous);
  const categories = byCategory(thisMonth);
  const chosen = categories.find((c) => c.key === category) ?? null;
  const bills = chosen
    ? thisMonth.filter((r) => (r.category_id ?? 'none') === chosen.key)
    : thisMonth;

  return (
    <>
      <Card>
        <p className="text-small text-muted">Total spent in {longMonth(month)}</p>
        <p className="text-[34px] leading-tight font-bold tabular-nums">{formatRs(sum)}</p>
        {compare && (
          <p
            className={cn(
              'text-small font-medium',
              compare.direction === 'less' && 'text-owed',
              compare.direction === 'more' && 'text-owe',
              compare.direction === 'same' && 'text-muted',
            )}
          >
            {compare.text}
          </p>
        )}
        <p className="mt-1 text-caption text-muted">
          Your share of group bills (not what you paid), plus expenses you added yourself.
        </p>
      </Card>

      {categories.length > 0 && (
        <CategoryCard
          categories={categories}
          chosen={chosen?.key ?? null}
          onCategory={onCategory}
        />
      )}

      <MonthsCard months={months} totals={totals} month={month} onMonth={onMonth} />

      <section aria-labelledby="bills-heading" className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          <h2 id="bills-heading" className="text-heading font-semibold">
            {chosen ? `${chosen.name} in ${longMonth(month)}` : `Bills in ${longMonth(month)}`}
          </h2>
          {chosen && (
            <button
              type="button"
              onClick={() => onCategory(null)}
              className="min-h-11 px-1 text-body font-semibold text-primary"
            >
              Show all
            </button>
          )}
        </div>
        <Link
          to="/spending/new"
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-control border border-dashed border-primary px-4 text-body font-semibold text-primary hover:bg-primary-tint/60"
        >
          <Icon name="add" size={20} />
          Add personal expense
        </Link>
        {bills.length === 0 ? (
          <EmptyState
            icon="pieChart"
            title={`Nothing spent in ${longMonth(month)}`}
            description="Bills you share in any of your groups, and expenses you add yourself, are added up here."
            className="py-6"
          />
        ) : (
          <ListCard>
            {bills.map((r) => (
              <li key={`${r.kind}-${r.expense_id}`}>
                <BillRow row={r} />
              </li>
            ))}
          </ListCard>
        )}
      </section>
    </>
  );
}

function BillRow({ row: r }: { row: SpendingRow }) {
  const personal = r.kind === 'personal';
  const where = personal
    ? 'Personal'
    : [r.group_name, r.group_deleted ? 'group deleted' : !r.can_open ? 'you left this group' : null]
        .filter(Boolean)
        .join(' • ');
  const content = (
    <>
      <CategoryIcon icon={r.category_icon} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-heading font-medium">{r.title}</span>
        <span className="block truncate text-small text-muted">
          {where} • {formatDate(r.expense_date)}
        </span>
      </span>
      <span className="shrink-0 text-heading font-semibold tabular-nums">
        {formatRs(r.share_amount)}
      </span>
    </>
  );
  const to = personal
    ? `/spending/${r.expense_id}/edit`
    : r.can_open && r.group_id
      ? `/groups/${r.group_id}/expenses/${r.expense_id}`
      : null;
  return to ? (
    <Link to={to} className="flex min-h-11 items-center gap-3 px-4 py-3 hover:bg-bg">
      {content}
    </Link>
  ) : (
    <div className="flex items-center gap-3 px-4 py-3">{content}</div>
  );
}

/** Spending by category as a ranked bar list: one hue, name and amount in words on each row. */
function CategoryCard({
  categories,
  chosen,
  onCategory,
}: {
  categories: CategoryTotal[];
  chosen: string | null;
  onCategory: (c: string | null) => void;
}) {
  const max = categories[0]?.total ?? 1;
  return (
    <Card as="section" aria-labelledby="category-heading" className="flex flex-col gap-3">
      <h2 id="category-heading" className="text-heading font-semibold">
        By category
      </h2>
      <ul className="flex flex-col gap-1">
        {categories.map((c) => {
          const on = chosen === c.key;
          return (
            <li key={c.key}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => onCategory(on ? null : c.key)}
                className={cn(
                  'flex min-h-11 w-full items-center gap-3 rounded-control px-2 py-2 text-left',
                  on ? 'bg-primary-tint' : 'hover:bg-bg',
                )}
              >
                <CategoryIcon icon={c.icon} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-body font-medium">{c.name}</span>
                    <span className="shrink-0 text-body font-semibold tabular-nums">
                      {formatRs(c.total)}
                    </span>
                  </span>
                  <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-track">
                    <span
                      className="block h-full rounded-full bg-primary"
                      style={{ width: `${Math.max(2, Math.round((c.total * 100) / max))}%` }}
                    />
                  </span>
                  <span className="mt-1 block text-caption text-muted">
                    {c.count} {c.count === 1 ? 'bill' : 'bills'}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** Last 6 months as bars (G3); the chosen month is dark teal with its amount above it. */
function MonthsCard({
  months,
  totals,
  month,
  onMonth,
}: {
  months: MonthKey[];
  totals: number[];
  month: MonthKey;
  onMonth: (m: MonthKey) => void;
}) {
  const max = Math.max(1, ...totals);
  return (
    <Card as="section" aria-labelledby="months-heading" className="flex flex-col gap-3">
      <h2 id="months-heading" className="text-heading font-semibold">
        Last {months.length} months
      </h2>
      <div className="flex items-end gap-2" role="group" aria-label="Spending per month">
        {months.map((m, i) => {
          const value = totals[i] ?? 0;
          const on = m === month;
          return (
            <button
              key={m}
              type="button"
              aria-pressed={on}
              aria-label={`${monthLabel(m)}: ${formatRs(value)}`}
              title={`${monthLabel(m)}: ${formatRs(value)}`}
              onClick={() => onMonth(m)}
              className="flex min-w-0 flex-1 flex-col items-center gap-1"
            >
              <span
                aria-hidden="true"
                className="h-4 text-caption font-semibold whitespace-nowrap text-ink tabular-nums"
              >
                {on ? formatRs(value) : ''}
              </span>
              <span className="flex h-28 w-full items-end">
                <span
                  className={cn(
                    'block w-full rounded-t-[4px]',
                    on ? 'bg-primary' : 'bg-primary-tint hover:bg-[#b5f5e6]',
                  )}
                  style={{
                    height: `${value === 0 ? 2 : Math.max(4, Math.round((value * 100) / max))}%`,
                  }}
                />
              </span>
              <span
                className={cn('text-caption', on ? 'font-semibold text-primary' : 'text-muted')}
              >
                {shortMonth(m)}
              </span>
            </button>
          );
        })}
      </div>
    </Card>
  );
}

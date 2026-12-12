import { Icon, type IconName } from '@/components/ui/Icon';
import { cn } from '@/lib/cn';
import type { PaymentMethodType } from '../types';

/** Figma: 36px tinted circle per type (bank teal, Raast amber, JazzCash rose). The title says the type in words. */
const look: Record<PaymentMethodType, { icon: IconName; className: string }> = {
  bank: { icon: 'bank', className: 'bg-primary-tint text-primary' },
  raast: { icon: 'bolt', className: 'bg-pending-bg text-ink' },
  jazzcash: { icon: 'smartphone', className: 'bg-avatar-rose text-ink' },
  easypaisa: { icon: 'smartphone', className: 'bg-confirmed-bg text-ink' },
  other: { icon: 'wallet', className: 'bg-avatar-indigo text-ink' },
};

export function MethodIcon({ type }: { type: PaymentMethodType }) {
  const { icon, className } = look[type];
  return (
    <span
      aria-hidden="true"
      className={cn('flex size-9 shrink-0 items-center justify-center rounded-full', className)}
    >
      <Icon name={icon} size={20} />
    </span>
  );
}

import type { ReactNode } from 'react';
import { IconButton } from '@/components/ui';
import { useGoBack } from '@/lib/useGoBack';

type AuthScreenProps = {
  title: string;
  subtitle?: string;
  /** Where Back goes when there is no history (opened from a link). */
  backTo?: string;
  children: ReactNode;
  footer?: ReactNode;
};

/** Figma Sign up / Log in: round back button, 24px bold title, muted subtitle, form, footer link at the bottom. */
export function AuthScreen({
  title,
  subtitle,
  backTo = '/welcome',
  children,
  footer,
}: AuthScreenProps) {
  const goBack = useGoBack(backTo);
  return (
    <main className="flex min-h-dvh flex-col px-4 pt-4 pb-[max(24px,env(safe-area-inset-bottom))]">
      <IconButton icon="arrowBack" label="Go back" onClick={goBack} className="self-start" />
      <div className="mt-6 flex flex-col gap-1">
        <h1 className="text-display font-bold">{title}</h1>
        {subtitle && <p className="text-body text-muted">{subtitle}</p>}
      </div>
      <div className="mt-6 flex flex-col gap-5">{children}</div>
      {footer && <p className="mt-auto pt-8 text-center text-body text-muted">{footer}</p>}
    </main>
  );
}

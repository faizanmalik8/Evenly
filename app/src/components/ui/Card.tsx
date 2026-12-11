import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

type CardProps = HTMLAttributes<HTMLElement> & {
  /** default: white card. tint: teal banner card (Figma "payments waiting for your confirmation"). */
  tone?: 'default' | 'tint';
  as?: 'div' | 'section' | 'article';
};

/** Figma: white, 1px #E2E8F0 border, 16px radius, 16px padding, soft shadow. */
export function Card({ tone = 'default', as: Tag = 'div', className, ...rest }: CardProps) {
  return (
    <Tag
      className={cn(
        'rounded-card border p-4',
        tone === 'default' && 'border-line bg-card shadow-card',
        tone === 'tint' && 'border-primary-border bg-primary-tint',
        className,
      )}
      {...rest}
    />
  );
}

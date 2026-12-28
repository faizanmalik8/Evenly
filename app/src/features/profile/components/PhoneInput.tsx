import { forwardRef } from 'react';
import { Input, type InputProps } from '@/components/ui/Input';
import { PK_PREFIX } from '@/lib/phone';

/** Mobile number field: accepts 3001234567, 0300 1234567, +923001234567, 00923001234567, etc. */
type PhoneInputProps = Omit<InputProps, 'prefix' | 'type' | 'label'> & { label?: string };

export const PhoneInput = forwardRef<HTMLInputElement, PhoneInputProps>(function PhoneInput(
  { label = 'Mobile number', hint, ...rest },
  ref,
) {
  return (
    <Input
      ref={ref}
      label={label}
      prefix={PK_PREFIX}
      type="tel"
      inputMode="tel"
      autoComplete="tel"
      placeholder="0300 1234567"
      maxLength={20}
      hint={hint ?? 'e.g. 0300 1234567 or 3001234567'}
      {...rest}
    />
  );
});

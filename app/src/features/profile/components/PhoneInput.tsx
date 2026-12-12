import { forwardRef } from 'react';
import { Input, type InputProps } from '@/components/ui/Input';
import { PK_PREFIX } from '@/lib/phone';

/** Mobile number field: fixed +92 in front; the user types the 10 digits that start with 3. */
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
      inputMode="numeric"
      autoComplete="tel-national"
      placeholder="3001234567"
      maxLength={13}
      hint={hint ?? 'Type the number after +92, starting with 3'}
      {...rest}
    />
  );
});

'use client';

import type { Ref } from 'react';
import { CODE_LENGTH, codeDigits } from '../../app/sign-in/access.ts';
import c from './code.module.css';

/**
 * A six-digit code, written into six boxes across the slip.
 *
 * Underneath is one ordinary input, laid over the boxes and invisible, because one input is what every other part of the
 * platform understands: a phone's keyboard offers the emailed code into it (`one-time-code`), a paste of "123 456" or
 * "123-456" lands whole, and a screen reader hears one labelled field rather than six boxes. The boxes only draw what
 * that input holds and where the next digit goes.
 */
export function CodeField({
  label,
  id,
  value,
  onChange,
  invalid = false,
  describedBy,
  inputRef,
  disabled = false,
  autoFocus = false,
}: {
  label: string;
  id?: string | undefined;
  value: string;
  onChange: (digits: string) => void;
  invalid?: boolean;
  describedBy?: string | undefined;
  inputRef?: Ref<HTMLInputElement> | undefined;
  disabled?: boolean;
  autoFocus?: boolean;
}) {
  // The box the next digit goes into; the last one once the code is complete.
  const next = Math.min(value.length, CODE_LENGTH - 1);
  return (
    <div className={c.code} data-invalid={invalid || undefined}>
      <input
        id={id}
        ref={inputRef}
        className={c.input}
        value={value}
        onChange={(e) => onChange(codeDigits(e.target.value))}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        enterKeyHint="go"
        autoCorrect="off"
        spellCheck={false}
        disabled={disabled}
        autoFocus={autoFocus}
        data-autofocus={autoFocus ? '' : undefined}
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
      />
      <div className={c.boxes} aria-hidden="true">
        {Array.from({ length: CODE_LENGTH }, (_, i) => (
          <span key={i} className={c.box} data-next={i === next || undefined}>
            {value[i] ?? ''}
          </span>
        ))}
      </div>
    </div>
  );
}

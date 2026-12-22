'use client';

import { type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes, forwardRef, useId } from 'react';
import { CheckIcon } from './icons.tsx';
import styles from './form.module.css';

/**
 * One labelled field of the workspace's forms: its label, the control, and under it either a hint or — once the
 * client has said something the field cannot take — what is wrong, in words, next to the field it concerns. A field
 * that has been checked and is right says so quietly with a tick. Never the browser's own bubble.
 */
export const Field = forwardRef<
  HTMLInputElement,
  Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> & {
    label: ReactNode;
    hint?: ReactNode;
    error?: string | null;
    valid?: boolean;
    adornment?: ReactNode;
    action?: ReactNode;
    mono?: boolean;
  }
>(function Field({ label, hint, error, valid = false, adornment, action, mono = false, className, ...input }, ref) {
  const id = useId();
  const noteId = `${id}-note`;
  const note = error ?? hint;
  return (
    <div className={`${styles.field}${className ? ` ${className}` : ''}`} data-invalid={error ? '' : undefined}>
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
      <div className={styles.control} data-valid={valid && !error ? '' : undefined}>
        {adornment ? <span className={styles.adornment}>{adornment}</span> : null}
        <input
          ref={ref}
          id={id}
          className={`${styles.input}${mono ? ` ${styles.mono}` : ''}`}
          aria-invalid={error ? true : undefined}
          {...(note ? { 'aria-describedby': noteId } : {})}
          {...input}
        />
        {valid && !error ? <CheckIcon className={styles.validIcon} /> : null}
        {action ? <span className={styles.action}>{action}</span> : null}
      </div>
      {note ? (
        <p id={noteId} className={error ? styles.error : styles.hint} {...(error ? { role: 'alert' } : {})}>
          {note}
        </p>
      ) : null}
    </div>
  );
});

/** A short choice between a few named options, drawn as one segmented control (a radio group underneath). */
export function Segmented<T extends string>({
  legend,
  value,
  options,
  onChange,
}: {
  legend: string;
  value: T;
  options: readonly { value: T; label: string; detail?: string }[];
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className={styles.segmentedSet}>
      <legend className={styles.label}>{legend}</legend>
      <div className={styles.segmented} data-count={options.length}>
        {options.map((o) => (
          <label key={o.value} className={styles.segment}>
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
            <span className={styles.segmentText}>
              <span className={styles.segmentLabel}>{o.label}</span>
              {o.detail ? <span className={styles.segmentDetail}>{o.detail}</span> : null}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** One of a few that need a line each: its name, and under it what it means. */
export function Options<T extends string>({
  legend,
  hideLegend = false,
  value,
  options,
  onChange,
  disabled = false,
}: {
  legend: ReactNode;
  hideLegend?: boolean;
  value: T | null;
  options: readonly { value: T; label: ReactNode; detail?: ReactNode; title?: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  const name = useId();
  return (
    <fieldset className={styles.options} disabled={disabled}>
      <legend className={hideLegend ? 'ix-visually-hidden' : styles.label}>{legend}</legend>
      <div>
        {options.map((o) => (
          <label key={o.value} title={o.title}>
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
            <span>
              <b>{o.label}</b>
              {o.detail ? <small>{o.detail}</small> : null}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** A box to tick beside a sentence. */
export function Check({ checked, onChange, disabled = false, children }: { checked: boolean; onChange: (next: boolean) => void; disabled?: boolean; children: ReactNode }) {
  return (
    <label className={styles.check}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

/** Any of a few, each a printed box that is filled in. They are kept in the order they are printed. */
export function Chips<T extends string>({ legend, options, value, onChange, hint }: { legend: string; options: readonly T[]; value: readonly T[]; onChange: (next: T[]) => void; hint?: ReactNode }) {
  return (
    <fieldset className={styles.chips}>
      <legend className={styles.label}>{legend}</legend>
      <div>
        {options.map((o) => (
          <label key={o}>
            <input type="checkbox" checked={value.includes(o)} onChange={(e) => onChange(options.filter((x) => (x === o ? e.target.checked : value.includes(x))))} />
            <span>{o}</span>
          </label>
        ))}
      </div>
      {hint ? <p className={styles.hint}>{hint}</p> : null}
    </fieldset>
  );
}

/** Room for a few sentences. */
export function TextArea({ label, hint, ...text }: { label: ReactNode; hint?: ReactNode } & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId();
  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
      <textarea id={id} className={styles.area} {...(hint ? { 'aria-describedby': `${id}-note` } : {})} {...text} />
      {hint ? (
        <p id={`${id}-note`} className={styles.hint}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** One of a list, in the same ruled box. */
export function Select({ label, hint, children, ...select }: { label: ReactNode; hint?: ReactNode; children: ReactNode } & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
      <select id={id} className={styles.select} {...(hint ? { 'aria-describedby': `${id}-note` } : {})} {...select}>
        {children}
      </select>
      {hint ? (
        <p id={`${id}-note`} className={styles.hint}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** On or off, said in words beside it for anyone who cannot see the knob. */
export function Switch({ checked, onChange, label, disabled = false }: { checked: boolean; onChange: (next: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className={styles.switch} disabled={disabled} onClick={() => onChange(!checked)}>
      <span className={styles.knob} aria-hidden="true" />
    </button>
  );
}

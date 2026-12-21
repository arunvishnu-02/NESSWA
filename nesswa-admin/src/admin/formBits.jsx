import { useState } from 'react';
import styles from './admin.module.css';

// Shared rules and small pieces for the admin forms, so every field checks the same way and shows
// its warning the same way. A rule returns '' when the value is fine, otherwise the warning text.

// ---- Cleaners: applied as the person types, so bad characters never land in the box ----------

// Digits only, at most `max`. A pasted "+91 98765 43210" or "098765 43210" keeps just the 10-digit number.
export function digitsOnly(value, max = 10) {
  let d = String(value ?? '').replace(/\D/g, '');
  if (max === 10) {
    if (d.length > 10 && d.startsWith('91')) d = d.slice(2);
    if (d.length > 10 && d.startsWith('0')) d = d.slice(1);
  }
  return d.slice(0, max);
}

// ---- Rules ------------------------------------------------------------------------------------

export function nameError(value, { label = 'a name', required = true } = {}) {
  const v = String(value ?? '').trim();
  if (!v) return required ? `Enter ${label}.` : '';
  if (v.length < 2) return 'Must be at least 2 characters.';
  if (v.length > 60) return 'Must be 60 characters or fewer.';
  if (!/^[\p{L}][\p{L}\s.'-]*$/u.test(v)) return 'Use letters only (spaces, . \' - are fine).';
  return '';
}

export function textError(value, { label = 'this', required = true, max = 80 } = {}) {
  const v = String(value ?? '').trim();
  if (!v) return required ? `Enter ${label}.` : '';
  if (v.length < 2) return 'Must be at least 2 characters.';
  if (v.length > max) return `Must be ${max} characters or fewer.`;
  return '';
}

export function emailError(value, { required = true } = {}) {
  const v = String(value ?? '').trim();
  if (!v) return required ? 'Enter an email address.' : '';
  if (v.length > 100) return 'Email is too long.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return 'Enter a valid email, like name@example.com.';
  return '';
}

export function phoneError(value, { required = true } = {}) {
  const v = String(value ?? '');
  if (!v) return required ? 'Enter a 10-digit mobile number.' : '';
  if (v.length !== 10) return `Mobile number must be exactly 10 digits (you have ${v.length}).`;
  if (!/^[6-9]/.test(v)) return 'Mobile number must start with 6, 7, 8 or 9.';
  return '';
}

export function passwordError(value, { required = true } = {}) {
  const v = String(value ?? '');
  if (!v) return required ? 'Enter a password.' : '';
  if (v.length < 6) return 'Password must be at least 6 characters.';
  if (v.length > 72) return 'Password must be 72 characters or fewer.';
  return '';
}

export function piecesError(value, { required = false } = {}) {
  const v = String(value ?? '');
  if (!v) return required ? 'Enter the pieces.' : '';
  if (Number(v) < 1) return 'Pieces must be at least 1.';
  return '';
}

export const todayISO = () => new Date().toISOString().slice(0, 10);

export function futureDateError(value, { required = false } = {}) {
  if (!value) return required ? 'Pick a date.' : '';
  if (value < todayISO()) return 'The date cannot be in the past.';
  return '';
}

// ---- Showing warnings -------------------------------------------------------------------------

// A warning appears once a field has been left (blur) or the form was submitted once.
export function useWarnings() {
  const [touched, setTouched] = useState({});
  const [tried, setTried] = useState(false);
  return {
    show: (key) => tried || Boolean(touched[key]),
    blur: (key) => () => setTouched((t) => (t[key] ? t : { ...t, [key]: true })),
    tryAll: () => setTried(true),
  };
}

export function Warn({ msg }) {
  return msg ? <span className={styles.fieldWarn} role="alert">{msg}</span> : null;
}

// Class for an input that currently has a warning: red edge, red focus ring.
export const badClass = (msg) => (msg ? styles.inputBad : '');

// +91 box that takes digits only, never more than 10. Put it inside a <label className={ui.field}>.
export function PhoneBox({ value, onChange, onBlur, msg, placeholder = '98765 43210', disabled }) {
  return (
    <span className={`${styles.prefixInput} ${msg ? styles.invalidBox : ''}`}>
      <b>+91</b>
      <input
        type="tel"
        inputMode="numeric"
        data-only="phone"
        autoComplete="tel-national"
        maxLength={20}
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        aria-invalid={msg ? 'true' : undefined}
        onChange={(e) => onChange(digitsOnly(e.target.value, 10))}
        onBlur={onBlur}
      />
    </span>
  );
}

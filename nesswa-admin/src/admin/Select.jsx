import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckIcon, ChevDownIcon } from './AdminIcons';
import styles from './admin.module.css';

// The dashboard's dropdown, in place of the browser's <select> (whose open list cannot be styled).
// Same look on every screen size.
//
//   <Select value={v} onChange={setV} options={[{ value, label, group?, disabled? }]} placeholder="Choose…" />
//
// variant: 'field' (looks like a form input, the default) or 'pill' (a toolbar button, with `icon`).
// `invalid` draws the red edge. `fireOnSame` calls onChange even when the chosen option is picked again
// (Reports uses it to reopen the calendar for a custom period that is already applied). Options with a `group` get a heading whenever the group changes.
// Keyboard: Enter / Space / arrows open it; arrows move; Enter picks; Esc closes; letters jump.
export default function Select({
  value, onChange, options, placeholder = 'Choose…', variant = 'field', icon = null,
  disabled = false, invalid = false, className = '', ariaLabel, id, fireOnSame = false,
}) {
  const [open, setOpen] = useState(false);
  const [box, setBox] = useState(null);       // where the list goes: { top|bottom, left, width, maxHeight }
  const [active, setActive] = useState(-1);
  const btn = useRef(null);
  const list = useRef(null);
  const listId = useId();
  const typed = useRef({ text: '', at: 0 });

  const current = options.find((o) => o.value === value);
  const enabled = useMemo(() => options.map((o, i) => (o.disabled ? -1 : i)).filter((i) => i >= 0), [options]);

  const place = useCallback(() => {
    if (!btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const roomBelow = window.innerHeight - r.bottom - 14;
    const roomAbove = r.top - 14;
    const wanted = Math.min(options.length * 42 + 16 + options.filter((o, i) => o.group && o.group !== options[i - 1]?.group).length * 26, 340);
    const up = roomBelow < Math.min(wanted, 220) && roomAbove > roomBelow;
    const width = Math.max(r.width, variant === 'pill' ? 200 : 0);
    const left = Math.max(10, Math.min(r.left, window.innerWidth - width - 10));
    setBox({
      left, width, maxHeight: Math.max(120, Math.min(wanted, up ? roomAbove : roomBelow)),
      ...(up ? { bottom: window.innerHeight - r.top + 6 } : { top: r.bottom + 6 }),
    });
  }, [options, variant]);

  const show = () => {
    if (disabled) return;
    place();
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  };
  const close = useCallback((refocus = true) => { setOpen(false); if (refocus) btn.current?.focus(); }, []);
  const pick = (o) => { if (o.disabled) return; close(); if (o.value !== value || fireOnSame) onChange(o.value); };

  // Keep the list attached to its box while the page or a side panel scrolls or the window resizes.
  useLayoutEffect(() => {
    if (!open) return undefined;
    const move = () => place();
    window.addEventListener('resize', move);
    window.addEventListener('scroll', move, true);
    return () => { window.removeEventListener('resize', move); window.removeEventListener('scroll', move, true); };
  }, [open, place]);

  // Click outside, Esc (swallowed so a side panel behind does not close too), arrows, letters.
  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => { if (!btn.current?.contains(e.target) && !list.current?.contains(e.target)) setOpen(false); };
    const key = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
      if (e.key === 'Tab') { setOpen(false); return; }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const at = enabled.indexOf(active);
        const next = e.key === 'ArrowDown' ? enabled[Math.min(enabled.length - 1, at + 1)] : enabled[Math.max(0, at - 1)];
        setActive(next ?? active);
        return;
      }
      if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); setActive(e.key === 'Home' ? enabled[0] : enabled[enabled.length - 1]); return; }
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); if (options[active]) pick(options[active]); return; }
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
        const now = Date.now();
        typed.current = { text: (now - typed.current.at < 700 ? typed.current.text : '') + e.key.toLowerCase(), at: now };
        const hit = enabled.find((i) => String(options[i].label).toLowerCase().startsWith(typed.current.text));
        if (hit != null) setActive(hit);
      }
    };
    document.addEventListener('mousedown', outside, true);
    document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('mousedown', outside, true); document.removeEventListener('keydown', key, true); };
  });

  // The active row stays in view as the arrows move.
  useEffect(() => {
    if (open) list.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  const onButtonKey = (e) => {
    if (open || disabled) return;
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); show(); }
  };

  return (
    <>
      <button
        ref={btn}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel}
        aria-invalid={invalid ? 'true' : undefined}
        disabled={disabled}
        className={`${variant === 'pill' ? styles.selPill : styles.selField} ${invalid ? styles.selInvalid : ''} ${open ? styles.selOpen : ''} ${className}`}
        onClick={() => (open ? close(false) : show())}
        onKeyDown={onButtonKey}
      >
        {icon && <span className={styles.selIcon}>{icon}</span>}
        <span className={`${styles.selValue} ${current ? '' : styles.selPlaceholder}`}>{current ? current.label : placeholder}</span>
        <ChevDownIcon width={16} height={16} className={`${styles.selChev} ${open ? styles.selChevOpen : ''}`} />
      </button>

      {open && box && createPortal(
        <ul ref={list} id={listId} role="listbox" aria-label={ariaLabel}
          className={styles.selList} style={{ left: box.left, width: box.width, maxHeight: box.maxHeight, top: box.top, bottom: box.bottom }}>
          {options.map((o, i) => {
            const on = o.value === value;
            const heading = o.group && o.group !== options[i - 1]?.group;
            return (
              <li key={`${o.group ?? ''}|${o.value}`} role="presentation">
                {heading && <div className={styles.selGroup}>{o.group}</div>}
                <div
                  role="option"
                  aria-selected={on}
                  aria-disabled={o.disabled || undefined}
                  data-active={i === active}
                  className={`${styles.selItem} ${on ? styles.selItemOn : ''} ${i === active ? styles.selItemActive : ''} ${o.disabled ? styles.selItemOff : ''}`}
                  onMouseEnter={() => !o.disabled && setActive(i)}
                  onClick={() => pick(o)}
                >
                  <span className={styles.selItemLabel}>{o.label}</span>
                  {o.hint && <small className={styles.selItemHint}>{o.hint}</small>}
                  <span className={styles.selTick}>{on && <CheckIcon width={16} height={16} />}</span>
                </div>
              </li>
            );
          })}
          {options.length === 0 && <li className={styles.selEmpty}>Nothing to choose</li>}
        </ul>,
        document.body,
      )}
    </>
  );
}

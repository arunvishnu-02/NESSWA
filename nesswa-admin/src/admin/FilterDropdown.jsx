import { useEffect, useId, useRef, useState } from 'react';
import { CheckIcon, ChevDownIcon } from './AdminIcons';
import styles from './admin.module.css';
import useScrollLock from './useScrollLock';

// The styled stand-in for a <select> (and a row of filter tabs) on phones. A custom list instead of
// the browser's own, because the phone's picker cannot be styled. It only shows below the mobile
// breakpoint (see .filterDrop in admin.module.css): desktop keeps its tabs or plain <select>, marked
// `desktopOnly`.
//
// options: [{ value, label, short?, count? }]. `short` is what a compact button shows on a phone.
// `placeholder` shows when `value` matches no option (Reports' "Custom dates", "+ Add state").
//
// variant:
//   filter  — full-width box with a small label inside ("Status  All  2")      [default]
//   compact — a toolbar pill: optional `icon`, the value, an arrow (Orders sort, + Add state)
//   icon    — a square toolbar button with only `icon` (for example a sort button)
//   field   — looks like the form inputs, for a dropdown inside a form (Coupon "Applies to")
export default function FilterDropdown({
  label = 'Status', options, value, onChange, placeholder = '', className = '',
  variant: variantProp, compact = false, icon = null, disabled = false,
}) {
  const variant = variantProp ?? (compact ? 'compact' : 'filter');
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState({ up: false, end: false, maxHeight: undefined });
  const listId = useId();
  const buttonRef = useRef(null);
  const listRef = useRef(null);
  const current = options.find((o) => o.value === value);
  const shownText = current?.label ?? placeholder;

  // While the list is open the page behind it stays still; the list itself still scrolls.
  useScrollLock(open, listRef);

  // Esc closes; opening moves focus onto the picked item so the keyboard starts there.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); buttonRef.current?.focus(); }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const items = [...(listRef.current?.querySelectorAll('button') ?? [])];
        const at = items.indexOf(document.activeElement);
        const next = e.key === 'ArrowDown' ? Math.min(items.length - 1, at + 1) : Math.max(0, at - 1);
        items[next]?.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    (listRef.current?.querySelector('[aria-selected="true"]') ?? listRef.current?.querySelector('button'))?.focus({ preventScroll: true });
    return () => document.removeEventListener('keydown', onKey, true);
  }, [open]);

  const toggle = () => {
    if (!open && buttonRef.current) setPlace(placeList(buttonRef.current, options.length, variant !== 'filter' && variant !== 'field'));
    setOpen((o) => !o);
  };

  const pick = (v) => {
    setOpen(false);
    if (v !== value) onChange(v);
    buttonRef.current?.focus();
  };

  const variantClass = {
    compact: styles.filterDropCompact, icon: styles.filterDropIconOnly, field: styles.filterDropField,
  }[variant] ?? '';

  return (
    <div className={`${styles.filterDrop} ${variantClass} ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        className={`${styles.filterDropBtn} ${open ? styles.filterDropBtnOpen : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={variant === 'filter' ? undefined : `${label}: ${shownText}`}
        title={variant === 'icon' ? `${label}: ${shownText}` : undefined}
        disabled={disabled}
        onClick={toggle}
      >
        {variant === 'icon' ? (
          <span className={styles.filterDropIcon}>{icon}</span>
        ) : (
          <>
            {variant === 'filter' && <span className={styles.filterDropLabel}>{label}</span>}
            {variant === 'compact' && icon && <span className={styles.filterDropIcon}>{icon}</span>}
            <span className={`${styles.filterDropValue} ${current ? '' : styles.filterDropPlaceholder}`}>
              {variant === 'compact' && current?.short ? (
                <><span className={styles.filterDropLong}>{current.label}</span><span className={styles.filterDropShort}>{current.short}</span></>
              ) : shownText}
            </span>
            {current?.count != null && <span className={styles.filterDropCount}>{current.count}</span>}
            <ChevDownIcon width={16} height={16} className={`${styles.filterDropChev} ${open ? styles.filterDropChevOpen : ''}`} />
          </>
        )}
      </button>

      {open && (
        <>
          <div className={styles.filterDropScrim} onClick={() => setOpen(false)} />
          <ul
            ref={listRef}
            id={listId}
            className={`${styles.filterDropList} ${place.end ? styles.filterDropListEnd : ''} ${place.up ? styles.filterDropListUp : ''}`}
            style={{ maxHeight: place.maxHeight }}
            role="listbox"
            aria-label={label}
          >
            {options.map((o) => {
              const on = o.value === value;
              return (
                <li key={o.value} role="presentation">
                  <button
                    type="button"
                    role="option"
                    aria-selected={on}
                    className={`${styles.filterDropItem} ${on ? styles.filterDropItemOn : ''}`}
                    onClick={() => pick(o.value)}
                  >
                    <span className={styles.filterDropItemLabel}>{o.label}</span>
                    {o.count != null && <span className={styles.filterDropItemCount}>{o.count}</span>}
                    <span className={styles.filterDropTick}>{on && <CheckIcon width={16} height={16} />}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}

// Where an opening list should go so it stays in view: below its box unless there is clearly more
// room above, as tall as the room allows, and (for small toolbar buttons, whose list is at least
// 200px wide) lined up with the right edge when it would otherwise run off the screen. The room is
// measured inside the pop-up or side panel the box sits in (anything outside it is cut off), or
// the screen when there is none.
export function placeList(anchor, count, mayAlignEnd = true) {
  const r = anchor.getBoundingClientRect();
  let top = 0; let bottom = window.innerHeight;
  for (let el = anchor.parentElement; el && el !== document.body; el = el.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(el).overflowY)) {
      const box = el.getBoundingClientRect();
      top = Math.max(top, box.top); bottom = Math.min(bottom, box.bottom);
      break;
    }
  }
  const wanted = Math.min(count * 46 + 14, 420, window.innerHeight * 0.6);
  const below = bottom - r.bottom - 16;
  const above = r.top - top - 16;
  const up = below < wanted && above > below;
  return {
    up,
    end: mayAlignEnd && r.left + Math.max(r.width, 200) > window.innerWidth - 12,
    maxHeight: Math.max(120, Math.min(wanted, up ? above : below)),
  };
}

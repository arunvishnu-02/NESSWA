import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeftIcon, ArrowRightIcon, CalendarIcon, XIcon } from './AdminIcons';
import styles from './admin.module.css';

// The dashboard's date picker, in place of the browser's <input type="date"> (whose calendar cannot
// be styled). The value is a plain 'YYYY-MM-DD' string, or '' for no date, as before.
//
//   <DateField value={d} onChange={setD} min="2026-01-01" max="2026-12-31" placeholder="Pick a date" />
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const pad = (n) => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const parse = (v) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? ''));
  return m ? { y: +m[1], m: +m[2] - 1, d: +m[3] } : null;
};
const todayParts = () => { const t = new Date(); return { y: t.getFullYear(), m: t.getMonth(), d: t.getDate() }; };
const nice = (v) => { const p = parse(v); return p ? `${p.d} ${MONTHS[p.m].slice(0, 3)} ${p.y}` : ''; };

export default function DateField({
  value, onChange, min, max, placeholder = 'Pick a date', disabled = false, invalid = false, ariaLabel, id, clearable = true,
}) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(() => parse(value) ?? todayParts());   // the month being shown
  const [box, setBox] = useState(null);
  const btn = useRef(null);
  const pop = useRef(null);
  const popId = useId();
  const picked = parse(value);
  const today = todayParts();

  const place = useCallback(() => {
    if (!btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const width = 300;
    const height = 372;
    const up = window.innerHeight - r.bottom < height + 16 && r.top > window.innerHeight - r.bottom;
    setBox({
      left: Math.max(10, Math.min(r.left, window.innerWidth - width - 10)),
      ...(up ? { bottom: window.innerHeight - r.top + 6 } : { top: r.bottom + 6 }),
    });
  }, []);

  const show = () => {
    if (disabled) return;
    setView(parse(value) ?? todayParts());
    place();
    setOpen(true);
  };
  const close = useCallback((refocus = true) => { setOpen(false); if (refocus) btn.current?.focus(); }, []);

  useLayoutEffect(() => {
    if (!open) return undefined;
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, [open, place]);

  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => { if (!btn.current?.contains(e.target) && !pop.current?.contains(e.target)) setOpen(false); };
    const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
    document.addEventListener('mousedown', outside, true);
    document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('mousedown', outside, true); document.removeEventListener('keydown', key, true); };
  }, [open, close]);

  const blocked = (y, m, d) => {
    const v = iso(y, m, d);
    return Boolean((min && v < min) || (max && v > max));
  };
  const step = (dm) => setView((v) => { const t = new Date(v.y, v.m + dm, 1); return { y: t.getFullYear(), m: t.getMonth(), d: 1 }; });
  const choose = (y, m, d) => { if (blocked(y, m, d)) return; onChange(iso(y, m, d)); close(); };

  // 6 rows of 7, Sunday first, with the neighbouring months' days greyed in the gaps.
  const first = new Date(view.y, view.m, 1).getDay();
  const cells = Array.from({ length: 42 }, (_, i) => new Date(view.y, view.m, i - first + 1));

  return (
    <>
      <div className={`${styles.dfWrap} ${invalid ? styles.selInvalid : ''} ${open ? styles.selOpen : ''} ${disabled ? styles.dfDisabled : ''}`}>
        <button
          ref={btn}
          id={id}
          type="button"
          className={styles.dfBtn}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={popId}
          aria-label={ariaLabel ? `${ariaLabel}${value ? `: ${nice(value)}` : ''}` : undefined}
          aria-invalid={invalid ? 'true' : undefined}
          disabled={disabled}
          onClick={() => (open ? close(false) : show())}
        >
          <CalendarIcon width={16} height={16} className={styles.dfIcon} />
          <span className={value ? styles.dfValue : styles.dfPlaceholder}>{value ? nice(value) : placeholder}</span>
        </button>
        {clearable && value && !disabled && (
          <button type="button" className={styles.dfClear} aria-label="Clear date" onClick={() => onChange('')}><XIcon width={14} height={14} /></button>
        )}
      </div>

      {open && box && createPortal(
        <div ref={pop} id={popId} role="dialog" aria-label="Choose a date" className={styles.dfPop} style={box}>
          <div className={styles.dfHead}>
            <button type="button" className={styles.dfNav} aria-label="Previous month" onClick={() => step(-1)}><ArrowLeftIcon width={16} height={16} /></button>
            <div className={styles.dfTitle}>
              <strong>{MONTHS[view.m]}</strong>
              <span className={styles.dfYear}>
                <button type="button" aria-label="Previous year" onClick={() => step(-12)}>‹</button>
                {view.y}
                <button type="button" aria-label="Next year" onClick={() => step(12)}>›</button>
              </span>
            </div>
            <button type="button" className={styles.dfNav} aria-label="Next month" onClick={() => step(1)}><ArrowRightIcon width={16} height={16} /></button>
          </div>
          <div className={styles.dfGrid} role="grid">
            {DAYS.map((d) => <span key={d} className={styles.dfDow}>{d}</span>)}
            {cells.map((c) => {
              const y = c.getFullYear(); const m = c.getMonth(); const d = c.getDate();
              const out = m !== view.m;
              const isPicked = picked && picked.y === y && picked.m === m && picked.d === d;
              const isToday = today.y === y && today.m === m && today.d === d;
              const off = blocked(y, m, d);
              return (
                <button
                  key={iso(y, m, d)}
                  type="button"
                  disabled={off}
                  aria-label={`${d} ${MONTHS[m]} ${y}`}
                  aria-pressed={Boolean(isPicked)}
                  className={`${styles.dfDay} ${out ? styles.dfOut : ''} ${isToday ? styles.dfToday : ''} ${isPicked ? styles.dfPicked : ''}`}
                  onClick={() => choose(y, m, d)}
                >{d}</button>
              );
            })}
          </div>
          <div className={styles.dfFoot}>
            <button type="button" disabled={blocked(today.y, today.m, today.d)} onClick={() => choose(today.y, today.m, today.d)}>Today</button>
            {clearable && <button type="button" disabled={!value} onClick={() => { onChange(''); close(); }}>Clear</button>}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

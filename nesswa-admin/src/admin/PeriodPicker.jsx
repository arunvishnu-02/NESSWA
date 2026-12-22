import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeftIcon, ArrowRightIcon } from './AdminIcons';
import styles from './admin.module.css';

// Reports' period picker: choose a YEAR, see its MONTHS with their totals, and if needed go on to a
// single DAY. Nothing more is required: "Whole year" or a month already gives the report.
//
//   value  { year, month: null | 0..11, day: '' | 'YYYY-MM-DD' }
//   stats  (year) => 12 × { orders, revenue }, the month list's figures
//   onChange(value)   a choice was made;  onClose()  the picker should go away
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const short = (n) => (n >= 100000 ? `${(n / 100000).toFixed(1).replace(/\.0$/, '')}L` : n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}K` : String(Math.round(n)));

export default function PeriodPicker({ anchorSelector, value, stats, minYear = 2024, onChange, onClose }) {
  const now = new Date();
  const thisYear = now.getFullYear();
  const today = iso(now);
  const [view, setView] = useState('months');                                   // always opens on the month list
  const [year, setYear] = useState(value.year);                                    // the year whose months are listed
  const [cal, setCal] = useState({ y: value.year, m: value.month ?? now.getMonth() }); // the month whose days are shown
  const [box, setBox] = useState(null);
  const pop = useRef(null);

  const place = useCallback(() => {
    const anchor = document.querySelector(anchorSelector);
    if (!anchor) return;
    const r = anchor.getBoundingClientRect();
    const width = 320; const height = 440;
    const up = window.innerHeight - r.bottom < height + 16 && r.top > window.innerHeight - r.bottom;
    setBox({
      left: Math.max(10, Math.min(r.left, window.innerWidth - width - 10)),
      ...(up ? { bottom: window.innerHeight - r.top + 6 } : { top: r.bottom + 6 }),
    });
  }, [anchorSelector]);

  useLayoutEffect(() => {
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, [place]);

  useEffect(() => {
    const outside = (e) => {
      if (pop.current?.contains(e.target) || document.querySelector(anchorSelector)?.contains(e.target)) return;
      onClose();
    };
    const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } };
    document.addEventListener('mousedown', outside, true);
    document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('mousedown', outside, true); document.removeEventListener('keydown', key, true); };
  }, [anchorSelector, onClose]);

  const figures = stats(year);
  const monthOn = (m) => value.month === m && value.year === year;

  const pickYear = () => { onChange({ year, month: null, day: '' }); onClose(); };
  const pickMonth = (m) => { onChange({ year, month: m, day: '' }); setCal({ y: year, m }); setView('days'); };
  const pickDay = (v) => { onChange({ year: cal.y, month: cal.m, day: v }); onClose(); };
  const pickWholeMonth = () => { onChange({ year: cal.y, month: cal.m, day: '' }); onClose(); };
  const stepMonth = (d) => setCal((c) => { const t = new Date(c.y, c.m + d, 1); return { y: t.getFullYear(), m: t.getMonth() }; });

  const first = new Date(cal.y, cal.m, 1).getDay();
  const cells = Array.from({ length: 42 }, (_, i) => new Date(cal.y, cal.m, i - first + 1));
  const nextMonthBlocked = new Date(cal.y, cal.m + 1, 1) > now;

  return box && createPortal(
    <div ref={pop} role="dialog" aria-label="Choose a period" className={styles.dfPop} style={{ ...box, width: 320 }}>
      {view === 'months' ? (
        <>
          <div className={styles.dfHead}>
            <button type="button" className={styles.dfNav} aria-label="Previous year" disabled={year <= minYear} onClick={() => setYear((y) => y - 1)}><ArrowLeftIcon width={16} height={16} /></button>
            <div className={styles.dfTitle}><strong>{year}</strong><span className={styles.dfYear}>Pick a month</span></div>
            <button type="button" className={styles.dfNav} aria-label="Next year" disabled={year >= thisYear} onClick={() => setYear((y) => y + 1)}><ArrowRightIcon width={16} height={16} /></button>
          </div>
          <button type="button" className={`${styles.ppWhole} ${value.month == null && value.year === year ? styles.ppOn : ''}`} onClick={pickYear}>
            Whole year {year}
            <small>{figures.reduce((n, f) => n + f.orders, 0)} orders · ₹{short(figures.reduce((n, f) => n + f.revenue, 0))}</small>
          </button>
          <div className={styles.ppMonths} role="list">
            {MONTH_NAMES.map((name, m) => {
              const future = new Date(year, m, 1) > now;
              return (
                <button key={name} type="button" role="listitem" disabled={future} aria-pressed={monthOn(m)}
                  className={`${styles.ppMonth} ${monthOn(m) ? styles.ppOn : ''}`} onClick={() => pickMonth(m)}>
                  <strong>{name.slice(0, 3)}</strong>
                  <small>{figures[m].orders ? `₹${short(figures[m].revenue)}` : '—'}</small>
                  <small>{figures[m].orders ? `${figures[m].orders} order${figures[m].orders === 1 ? '' : 's'}` : 'no orders'}</small>
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <>
          <div className={styles.dfHead}>
            <button type="button" className={styles.dfNav} aria-label="Previous month" onClick={() => stepMonth(-1)}><ArrowLeftIcon width={16} height={16} /></button>
            <div className={styles.dfTitle}>
              <strong>{MONTH_NAMES[cal.m]}</strong>
              <span className={styles.dfYear}>{cal.y}</span>
            </div>
            <button type="button" className={styles.dfNav} aria-label="Next month" disabled={nextMonthBlocked} onClick={() => stepMonth(1)}><ArrowRightIcon width={16} height={16} /></button>
          </div>
          <div className={styles.dfGrid} role="grid">
            {DAYS.map((d) => <span key={d} className={styles.dfDow}>{d}</span>)}
            {cells.map((c) => {
              const v = iso(c);
              const out = c.getMonth() !== cal.m;
              return (
                <button key={v} type="button" disabled={v > today || out}
                  aria-label={`${c.getDate()} ${MONTH_NAMES[c.getMonth()]} ${c.getFullYear()}`}
                  aria-pressed={value.day === v}
                  className={`${styles.dfDay} ${out ? styles.dfOut : ''} ${v === today ? styles.dfToday : ''} ${value.day === v ? styles.dfPicked : ''}`}
                  onClick={() => pickDay(v)}>{out ? '' : c.getDate()}</button>
              );
            })}
          </div>
          <div className={styles.dfFoot}>
            <button type="button" onClick={() => { setYear(cal.y); setView('months'); }}>‹ All months</button>
            <button type="button" onClick={pickWholeMonth}>Whole month</button>
          </div>
        </>
      )}
    </div>,
    document.body,
  );
}

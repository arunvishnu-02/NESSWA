import { useEffect, useId, useRef, useState } from 'react';
import useIsMobile from './useIsMobile';
import { useScrollBlock } from './useScrollLock';
import { placeList } from './FilterDropdown';
import styles from './admin.module.css';

// A text box with suggestions you can pick or ignore (courier names, product categories).
// Desktop keeps the browser's own <datalist>. On phones that list cannot be styled, so this draws
// its own, in the same look as the admin dropdowns: it opens as you focus or type, shows the
// suggestions that match, and picking one fills the box — exactly what the datalist did.
export default function SuggestInput({ value, onChange, options, wrapClassName = '', ...inputProps }) {
  const mobile = useIsMobile();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState({ up: false, end: false, maxHeight: undefined });
  const boxRef = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  const q = String(value ?? '').trim().toLowerCase();
  const matches = options.filter((o) => o.toLowerCase() !== q && (!q || o.toLowerCase().includes(q))).slice(0, 30);
  const showing = mobile && open && matches.length > 0;
  // Nothing behind the open list scrolls; the box keeps the keyboard focus.
  useScrollBlock(showing, listRef);

  useEffect(() => {
    if (!showing) return undefined;
    const away = (e) => { if (!boxRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('touchstart', away);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('touchstart', away); };
  }, [showing]);

  const measure = () => { if (inputRef.current) setPlace(placeList(inputRef.current, matches.length || options.length, false)); };
  const show = () => { measure(); setOpen(true); };
  // A box that gets focus as its pop-up slides in measures again once the slide has finished.
  useEffect(() => {
    if (!showing) return undefined;
    const t = setTimeout(measure, 280);
    return () => clearTimeout(t);
  }, [showing]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!mobile) {
    return (
      <>
        <input {...inputProps} value={value} onChange={(e) => onChange(e.target.value)} list={listId} />
        <datalist id={listId}>{options.map((o) => <option key={o} value={o} />)}</datalist>
      </>
    );
  }

  return (
    <div ref={boxRef} className={`${styles.suggestBox} ${wrapClassName}`}>
      <input
        {...inputProps}
        ref={inputRef}
        value={value}
        autoComplete="off"
        role="combobox"
        aria-expanded={showing}
        aria-controls={listId}
        onFocus={(e) => { show(); inputProps.onFocus?.(e); }}
        onChange={(e) => { onChange(e.target.value); show(); }}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && showing) { e.stopPropagation(); setOpen(false); return; }
          if (e.key === 'Enter') setOpen(false);
          inputProps.onKeyDown?.(e);
        }}
      />
      {showing && (
        <ul ref={listRef} id={listId} role="listbox" style={{ maxHeight: place.maxHeight }}
          className={`${styles.filterDropList} ${styles.suggestList} ${place.up ? styles.filterDropListUp : ''}`}>
          {matches.map((o) => (
            <li key={o} role="presentation">
              <button type="button" role="option" aria-selected="false" className={styles.filterDropItem}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => { onChange(o); setOpen(false); inputRef.current?.focus(); }}>
                <span className={styles.filterDropItemLabel}>{o}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

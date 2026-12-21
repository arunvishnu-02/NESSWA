import { useState } from 'react';
import { swatchFor } from '../data/products';
import { XIcon } from './AdminIcons';
import styles from './admin.module.css';
import useOverlayLock from './useOverlayLock';
import useClosing from './useClosing';

// The popup behind "Add attribute" and "Add <attribute>" on the product form: a title, one input,
// the things that already exist as removable chips, and Cancel / Save.
// Accepts a comma-separated list so several values can go in at once.
export default function AttributeSheet({ title, placeholder, hint, chips = [], swatches = false, onRemoveChip, onSave, onClose: closeNow }) {
  useOverlayLock();
  const [closing, onClose] = useClosing(closeNow);
  const [draft, setDraft] = useState('');

  const commit = () => {
    const values = draft.split(',').map((v) => v.trim()).filter(Boolean);
    if (!values.length) return;
    onSave(values);
    setDraft('');
  };

  return (
    <div className={`${styles.overlay} ${closing ? styles.overlayOut : ''}`} onClick={onClose}>
      <div className={styles.sheet} onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className={styles.sheetHead}>
          <h3>{title}</h3>
          <button type="button" className={styles.sheetClose} aria-label="Close" onClick={onClose}>
            <XIcon width={20} height={20} />
          </button>
        </div>

        <input
          className={styles.sheetInput}
          autoFocus
          value={draft}
          placeholder={placeholder}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } }}
        />
        {hint && <p className={styles.variantsNote}>{hint}</p>}

        {chips.length > 0 && (
          <div className={styles.attrRow}>
            {chips.map((chip) => (
              <span key={chip} className={styles.attrChip}>
                {swatches && <i className={styles.attrSwatch} style={{ background: swatchFor(chip) }} />}
                {chip}
                <button type="button" aria-label={`Remove ${chip}`} onClick={() => onRemoveChip(chip)}>
                  <XIcon width={12} height={12} />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className={styles.sheetActions}>
          <button type="button" className={styles.sheetCancel} onClick={onClose}>Cancel</button>
          <button type="button" className={styles.sheetSave} onClick={() => { commit(); onClose(); }} disabled={!draft.trim()}>Save</button>
        </div>
      </div>
    </div>
  );
}

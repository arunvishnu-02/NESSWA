import { useEffect, useRef } from 'react';
import { XIcon } from './AdminIcons';
import ui from '../styles/ui.module.css';
import styles from './admin.module.css';
import useOverlayLock from './useOverlayLock';
import useClosing from './useClosing';

// A small themed confirm, in place of window.confirm. Escape and a click outside both cancel,
// and the confirm button takes focus so the keyboard path is Enter to accept, Escape to back out.
export default function ConfirmDialog({
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  onConfirm: confirmNow,
  onCancel: cancelNow,
  onTop = false, // true when opened from inside a side panel, which sits above the normal overlay
  danger = false, // red confirm button, for deleting things
  hideCancel = false, // a message with only an OK button
}) {
  useOverlayLock();
  const [closing, onCancel] = useClosing(cancelNow);
  const onConfirm = () => onCancel(confirmNow);
  const confirmRef = useRef(null);

  useEffect(() => {
    confirmRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onCancel(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <div className={`${styles.overlay} ${onTop ? styles.overlayTop : ''} ${closing ? styles.overlayOut : ''}`} onClick={onCancel}>
      <div
        className={styles.confirmModal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.modalHead}>
          <h3 id="confirm-title" className={styles.sideCardTitle}>{title}</h3>
          <button type="button" className={styles.iconAction} aria-label="Close" onClick={onCancel}>
            <XIcon width={16} height={16} />
          </button>
        </div>

        <p className={styles.confirmText}>{message}</p>

        <div className={styles.sideSplit}>
          {!hideCancel && <button type="button" className={ui.btnOutline} onClick={onCancel}>{cancelLabel}</button>}
          <button type="button" ref={confirmRef} className={danger ? ui.btnDanger : ui.btnDark} onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}

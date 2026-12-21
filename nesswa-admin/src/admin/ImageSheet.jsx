import { useState } from 'react';
import { UploadIcon, XIcon } from './AdminIcons';
import styles from './admin.module.css';
import useOverlayLock from './useOverlayLock';
import useClosing from './useClosing';

// The popup behind the image "+" buttons on the product form — same overlay/sheet shell as
// AttributeSheet, but for dragging/browsing a photo instead of typing values.
export default function ImageSheet({ title, uploading, current, onUpload, onRemove, onClose: closeNow }) {
  useOverlayLock();
  const [closing, onClose] = useClosing(closeNow);
  const [dragOver, setDragOver] = useState(false);

  const pick = (fileList) => {
    const file = Array.from(fileList ?? [])[0];
    if (file) onUpload(file);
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

        {current && (
          <div className={styles.imgTile} style={{ maxWidth: 160 }}>
            <img src={current.url} alt="" />
            {onRemove && (
              <button type="button" className={styles.imgRemove} aria-label="Remove image" onClick={onRemove}>
                <XIcon width={13} height={13} />
              </button>
            )}
          </div>
        )}

        <label
          className={`${styles.dropzone} ${styles.dropzoneFull} ${dragOver ? styles.dropzoneOn : ''}`}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); pick(e.dataTransfer.files); }}
        >
          <UploadIcon width={22} height={22} />
          <strong>{uploading ? 'Uploading…' : current ? 'Drop a photo to replace, or browse' : 'Drop a photo or browse'}</strong>
          <span>JPG / PNG · up to 5 MB</span>
          <input type="file" accept="image/png,image/jpeg" hidden disabled={uploading} onChange={(e) => pick(e.target.files)} />
        </label>

        <div className={styles.sheetActions}>
          <button type="button" className={styles.sheetSave} onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
}

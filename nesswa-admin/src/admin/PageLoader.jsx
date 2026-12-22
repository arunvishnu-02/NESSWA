import styles from './admin.module.css';

// The "loading" shown in place of a blank page: a small spinner, centred in the space available.
export default function PageLoader({ full = false }) {
  return (
    <div className={`${styles.loader} ${full ? styles.loaderFull : ''}`} role="status" aria-label="Loading">
      <i />
    </div>
  );
}

import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BellIcon, SearchIcon } from './AdminIcons';
import useAdminNotifications from './useAdminNotifications';
import useIsMobile from './useIsMobile';
import useScrollLock from './useScrollLock';
import { useStaffMode } from './StaffMode';
import { LogoutIcon } from './AdminIcons';
import styles from './admin.module.css';

// The notifications bell and its drop-down list. On desktop it sits in each page's head; on mobile
// it sits in the top corner of the app bar (AdminLayout) instead. Only one is rendered at a time,
// so the live order/enquiry feeds behind it are only subscribed to once.
export function NotifyBell() {
  const navigate = useNavigate();
  const { items } = useAdminNotifications();
  const [open, setOpen] = useState(false);
  const panelRef = useRef(null);
  useScrollLock(open, panelRef);

  const go = (to) => { setOpen(false); navigate(to); };

  return (
    <div className={styles.notifyWrap}>
      <button type="button" className={styles.iconBtn} aria-label={`Notifications${items.length ? ` (${items.length} new)` : ''}`} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <BellIcon />
        {items.length > 0 && <i className={styles.notifyDot} />}
      </button>
      {open && (
        <>
          <div className={styles.notifyScrim} onClick={() => setOpen(false)} />
          <div ref={panelRef} className={styles.notifyPanel} role="menu">
            <p className={styles.notifyHead}>Notifications</p>
            {items.length === 0 ? (
              <p className={styles.notifyEmpty}>You're all caught up.</p>
            ) : (
              items.map((n) => (
                <button key={n.id} type="button" role="menuitem" className={styles.notifyItem} onClick={() => go(n.to)}>
                  {n.text}
                </button>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
}

// Every admin screen opens with the same band: page title and breadcrumb on the left, search and
// notifications pinned to the top right. `children` sits between them for page-level actions
// (for example "+ Add product").
export default function AdminPageHead({ title, sub, children }) {
  const staff = useStaffMode();
  const mobile = useIsMobile();

  return (
    <div className={`${styles.pageHead} ${staff ? styles.staffHead : ''}`}>
      <div className={styles.pageHeadTitle}>
        <h1 className={styles.pageTitle}>{title}</h1>
        {sub && <p className={styles.pageSub}>{sub}</p>}
      </div>
      <div className={styles.pageHeadTools}>
        {children}
        {staff ? (
          <button type="button" className={`${styles.pillBtn} ${styles.staffLogout}`} onClick={staff.logout}><LogoutIcon width={16} height={16} />Log out</button>
        ) : (<>
        <label className={styles.topbarSearch}>
          <SearchIcon width={16} height={16} />
          <input placeholder="Search orders, products…" aria-label="Search" />
        </label>
        {!mobile && <NotifyBell />}
        </>)}
      </div>
    </div>
  );
}

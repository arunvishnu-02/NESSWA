import { Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import useAdmin from './useAdmin';
import useAdminCounts from './useAdminCounts';
import ConfirmDialog from './ConfirmDialog';
import useOverlayLock from './useOverlayLock';
import useIsMobile from './useIsMobile';
import { NotifyBell } from './AdminPageHead';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../supabase';
import logo from '../assets/logo.webp';
import PageLoader from './PageLoader';
import MobileGestures from './MobileGestures';
import {
  HomeIcon, BoxIcon, TagIcon, GridIcon, LayersIcon, UsersIcon, TicketIcon, ChartIcon,
  TruckIcon, GearIcon, LogoutIcon, MenuIcon, XIcon,
} from './AdminIcons';
import styles from './admin.module.css';

const NAV = [
  { to: '/admin', end: true, label: 'Dashboard', icon: HomeIcon },
  { to: '/admin/orders', label: 'Orders', icon: BoxIcon, badgeKey: 'activeOrders' },
  { to: '/admin/products', label: 'Products', icon: TagIcon },
  { to: '/admin/categories', label: 'Categories', icon: GridIcon },
  { to: '/admin/inventory', label: 'Inventory', icon: LayersIcon },
  { to: '/admin/customers', label: 'Customers', icon: UsersIcon },
  { to: '/admin/coupons', label: 'Coupons & offers', icon: TicketIcon },
  { to: '/admin/reports', label: 'Reports', icon: ChartIcon },
  { to: '/admin/delivery', label: 'Delivery', icon: TruckIcon },
];

function SidebarContent({ onNavigate, onLogout }) {
  const counts = useAdminCounts();

  return (
    <>
      <div className={styles.brandRow}>
        <Link to="/admin" className={styles.brand} onClick={onNavigate}>
          <img src={logo} alt="" />
          <span>
            <span className={styles.brandName}>NESSWA</span>
            <span className={styles.brandTag}>ADMIN PANEL</span>
          </span>
        </Link>
        {/* Only shown when the sidebar is the mobile drawer. */}
        <button type="button" className={styles.drawerClose} aria-label="Close menu" onClick={onNavigate}>
          <XIcon width={18} height={18} />
        </button>
      </div>

      <nav className={styles.nav}>
        {NAV.map(({ to, end, label, icon: Icon, badgeKey }) => {
          const badge = badgeKey ? counts[badgeKey] : null;
          return (
            <NavLink key={to} to={to} end={end} onClick={onNavigate}
              className={({ isActive }) => `${styles.navItem} ${isActive ? styles.navActive : ''}`}>
              <Icon />
              <span>{label}</span>
              {Boolean(badge) && <span className={styles.navBadge}>{badge}</span>}
            </NavLink>
          );
        })}
      </nav>

      <div className={styles.sidebarFoot}>
        <NavLink to="/admin/settings" onClick={onNavigate} className={({ isActive }) => `${styles.navItem} ${isActive ? styles.navActive : ''}`}>
          <GearIcon /><span>Settings</span>
        </NavLink>
        <button type="button" className={styles.navItem} onClick={onLogout}>
          <LogoutIcon /><span>Log out</span>
        </button>
      </div>

      <div className={styles.storeCard}>
        <p className={styles.storeLive}><i />Store is live</p>
        <p className={styles.storeUrl}>{window.location.host}</p>
        <a className={styles.viewStoreBtn} href="/" target="_blank" rel="noreferrer">View store</a>
      </div>
    </>
  );
}

export default function AdminLayout() {
  const { isAdmin, loading } = useAdmin();
  const { pathname } = useLocation();
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const mobile = useIsMobile();
  useOverlayLock(drawerOpen);
  // The dialog lives out here rather than in the sidebar: on mobile the sidebar is transformed
  // for the drawer slide, and a transformed ancestor would anchor the fixed overlay to it instead
  // of to the viewport.
  const [confirmingLogout, setConfirmingLogout] = useState(false);

  // The mobile menu closes on its own when the page changes or Esc is pressed.
  useEffect(() => { setDrawerOpen(false); }, [pathname]);
  useEffect(() => {
    if (!drawerOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setDrawerOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  // Online orders whose customer left the payment window open and never paid still hold stock.
  // Once per visit, cancel those older than 30 minutes (supabase/nesswa-setup.sql, cancel_stale_unpaid).
  // It is housekeeping, so it waits a few seconds and never competes with loading the page.
  useEffect(() => {
    if (!isAdmin) return undefined;
    const t = setTimeout(() => supabase.rpc('cancel_stale_unpaid').then(() => {}, () => {}), 4000);
    return () => clearTimeout(t);
  }, [isAdmin]);

  // Scoped to the admin panel so the storefront keeps its normal scrollbar.
  useEffect(() => {
    document.body.classList.add('admin-no-scrollbar');
    return () => document.body.classList.remove('admin-no-scrollbar');
  }, []);

  if (loading) return <PageLoader full />;
  if (!isAdmin) return <Navigate to={`/admin/login?next=${encodeURIComponent(pathname)}`} replace />;

  const doLogout = async () => {
    setConfirmingLogout(false);
    await logout();
    navigate('/admin/login');
  };

  return (
    <div className={styles.shell}>
      <MobileGestures />
      <aside className={`${styles.sidebar} ${drawerOpen ? styles.sidebarOpen : ''}`}>
        <SidebarContent onNavigate={() => setDrawerOpen(false)} onLogout={() => setConfirmingLogout(true)} />
      </aside>
      {drawerOpen && <div className={styles.scrim} onClick={() => setDrawerOpen(false)} />}

      {confirmingLogout && (
        <ConfirmDialog
          title="Log out?"
          message="You will need your email and password to get back into the admin panel."
          confirmLabel="Log out"
          cancelLabel="Stay signed in"
          onConfirm={doLogout}
          onCancel={() => setConfirmingLogout(false)}
        />
      )}

      <div className={styles.main}>
        {/* Mobile app bar: menu button and brand, pinned to the top while the page scrolls.
            Hidden on desktop, where the sidebar is always visible. */}
        <header className={styles.topbar}>
          <button type="button" className={styles.burger} aria-label="Open menu" aria-expanded={drawerOpen} onClick={() => setDrawerOpen(true)}>
            <MenuIcon width={20} height={20} />
          </button>
          <Link to="/admin" className={styles.topbarBrand}>
            <img src={logo} alt="" />
            <span className={styles.brandName}>NESSWA</span>
            <span className={styles.topbarTag}>ADMIN</span>
          </Link>
          {mobile && <div className={styles.topbarEnd}><NotifyBell /></div>}
        </header>
        <div className={styles.content}>
          {/* Each page is its own small file, loaded the first time it is opened. */}
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
        </div>
      </div>
    </div>
  );
}

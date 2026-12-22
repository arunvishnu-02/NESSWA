import { useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import useAdmin from '../useAdmin';
import { EyeIcon, EyeOffIcon } from '../AdminIcons';
import { emailError, useWarnings } from '../formBits';
import logo from '../../assets/logo.webp';
import ui from '../../styles/ui.module.css';
import styles from './AdminLogin.module.css';

export default function AdminLogin() {
  const { user, authLoading, login, logout } = useAuth();
  const { isAdmin, loading: adminLoading } = useAdmin();
  const [params] = useSearchParams();
  const target = params.get('next')?.startsWith('/admin') ? params.get('next') : '/admin';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const [keep, setKeep] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [signedInHere, setSignedInHere] = useState(false);
  const w = useWarnings();
  const problems = { email: emailError(email), password: password ? '' : 'Enter your password.' };

  if (authLoading || (user && adminLoading)) return null;
  if (user && isAdmin) return <Navigate to={target} replace />;
  // Signed in, but the account is not in the `admins` table (see supabase/nesswa-setup.sql).
  const notAdmin = Boolean(user && signedInHere && !isAdmin);

  const submit = async (e) => {
    e.preventDefault();
    w.tryAll();
    if (problems.email || problems.password) return;
    setSubmitting(true);
    setError('');
    const res = await login(email.trim(), password);
    setSubmitting(false);
    if (!res.ok) { setError(res.message); return; }
    setSignedInHere(true);
    // Once the admin check loads this page re-renders and an admin goes on to the dashboard.
  };

  return (
    <div className={styles.page}>
      <aside className={styles.hero}>
        <div className={styles.brand}>
          <img src={logo} alt="" />
          <span><strong>NESSWA</strong><small>ADMIN PANEL</small></span>
        </div>
        <div className={styles.heroBody}>
          <h1 className={ui.display}>RUN THE STORE.</h1>
          <p>Orders, customers, stock and the live catalogue for NESSWA, Tiruchirappalli.</p>
        </div>
        <p className={styles.heroFoot}>© {new Date().getFullYear()} NESSWA</p>
      </aside>

      <div className={styles.formSide}>
        <form className={styles.card} onSubmit={submit} noValidate>
          <h2 className={ui.display}>Log in</h2>
          <p className={styles.sub}>For the shop owner. Use the email and password of your dashboard account.</p>

          <label className={ui.field}>
            <span className={ui.label}>Email</span>
            <input className={`${ui.input} ${w.show('email') && problems.email ? styles.bad : ''}`} type="email" autoComplete="email" value={email} maxLength={100} onChange={(e) => setEmail(e.target.value.replace(/\s/g, ''))} onBlur={w.blur('email')} aria-invalid={w.show('email') && problems.email ? 'true' : undefined} />
            {w.show('email') && problems.email && <span className={styles.warn} role="alert">{problems.email}</span>}
          </label>
          <div className={ui.field}>
            <label className={ui.label} htmlFor="adminPassword">Password</label>
            <span className={styles.passwordBox}>
              <input id="adminPassword" className={`${ui.input} ${w.show('password') && problems.password ? styles.bad : ''}`} type={shown ? 'text' : 'password'} autoComplete="current-password" value={password} maxLength={72} onChange={(e) => setPassword(e.target.value)} onBlur={w.blur('password')} aria-invalid={w.show('password') && problems.password ? 'true' : undefined} />
              <button type="button" className={styles.eye} onClick={() => setShown((s) => !s)} aria-label={shown ? 'Hide password' : 'Show password'} aria-pressed={shown}>
                {shown ? <EyeOffIcon width={20} height={20} /> : <EyeIcon width={20} height={20} />}
              </button>
            </span>
            {w.show('password') && problems.password && <span className={styles.warn} role="alert">{problems.password}</span>}
          </div>

          <label className={styles.keep}>
            <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
            Keep me logged in
          </label>

          {error && <p className={ui.error} role="alert">{error}</p>}
          {notAdmin && (
            <p className={ui.error} role="alert">
              {email || user.email} can log in, but is not a dashboard admin yet. Add it with the one line in the setup guide, then log in again.{' '}
              <button type="button" style={{ background: 'none', border: 0, padding: 0, color: 'inherit', textDecoration: 'underline', cursor: 'pointer', font: 'inherit' }} onClick={() => { setSignedInHere(false); logout(); }}>Log out</button>
            </p>
          )}

          <button type="submit" className={`${ui.btnYellow} ${ui.block}`} disabled={submitting}>
            {submitting ? 'Logging in…' : 'Log in'}
          </button>

          <p className={styles.note}>New admins are added in Supabase. See DASHBOARD-SETUP.txt.</p>
        </form>
      </div>
    </div>
  );
}

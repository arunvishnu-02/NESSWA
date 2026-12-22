import { useEffect, useMemo, useRef, useState } from 'react';
import useAdminOrders from '../useAdminOrders';
import { axisTop, buildReport, monthStats, resolveRange, shortInr } from '../reportData';
import { exportExcel, exportPdf } from '../reportExport';
import { inr } from '../../data/products';
import { todayISO } from '../../data/coupons';
import AdminPageHead from '../AdminPageHead';
import PeriodPicker from '../PeriodPicker';
import { CalendarIcon, DownloadIcon } from '../AdminIcons';
import styles from '../admin.module.css';

const PAYMENT_TINTS = [styles.segInk, styles.segWarning, styles.segInfo, styles.segYellow];

function Meter({ label, value, max, trailing }) {
  return (
    <div className={styles.meterRow}>
      <span className={styles.meterLabel}>{label}</span>
      <span className={styles.meterTrack}>
        <i style={{ width: `${max ? Math.max((value / max) * 100, 2) : 0}%` }} />
      </span>
      <span className={styles.meterValue}>{trailing ?? value}</span>
    </div>
  );
}

function TrackRow({ label, sub, value, pct }) {
  return (
    <div className={styles.trackRow}>
      <div className={styles.trackTop}>
        <div>
          <strong>{label}</strong>
          {sub && <small>{sub}</small>}
        </div>
        <b>{value}</b>
      </div>
      <span className={styles.track}><i style={{ width: `${Math.max(pct, 2)}%` }} /></span>
    </div>
  );
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n) => String(n).padStart(2, '0');
const shortDate = (iso) => `${Number(iso.slice(8, 10))} ${SHORT_MONTHS[Number(iso.slice(5, 7)) - 1]}`;

// What the picker chose -> the dates the report covers.
function datesOf({ year, month, day }) {
  if (day) return { from: day, to: day, kind: 'day' };
  if (month != null) {
    const last = new Date(year, month + 1, 0).getDate();
    return { from: `${year}-${pad(month + 1)}-01`, to: `${year}-${pad(month + 1)}-${pad(last)}`, kind: 'month' };
  }
  return { from: `${year}-01-01`, to: `${year}-12-31`, kind: 'year' };
}
// The button's name: 'Dec 2026', '2026' or '19 Dec 2026'.
const periodName = ({ year, month, day }) => {
  if (day) return day === todayISO() ? `Today · ${shortDate(day)}` : `${shortDate(day)} ${year}`;
  if (month != null) return `${SHORT_MONTHS[month]} ${year}`;
  return String(year);
};

export default function AdminReports() {
  const { orders, loading } = useAdminOrders();
  // The report covers a year, a month or a day, chosen in the picker. It starts on the current month.
  const range = 'custom';
  const [sel, setSel] = useState(() => ({ year: new Date().getFullYear(), month: new Date().getMonth(), day: '' }));
  const custom = useMemo(() => datesOf(sel), [sel]);
  const [customOpen, setCustomOpen] = useState(false);
  // On a phone the chart is wider than the screen: start at the latest months and say it slides.
  const barsRef = useRef(null);
  const [slides, setSlides] = useState(false);

  const period = useMemo(() => resolveRange(range, custom), [range, custom]);
  const report = useMemo(() => buildReport(orders, period), [orders, period]);

  useEffect(() => {
    const el = barsRef.current;
    if (!el) return;
    el.scrollLeft = el.scrollWidth;
    setSlides(el.scrollWidth > el.clientWidth + 1);
  }, [report]);

  const chartMax = axisTop(Math.max(...report.weeks.flatMap((w) => [w.online, w.cod]), 0));
  const topSeller = report.bestSellers[0];
  const maxSize = Math.max(...report.sizes.map((s) => s.qty), 0);
  const paidOrders = report.payments.reduce((n, p) => n + p.count, 0);

  const rangeNote = period.label;

  return (
    <>
      <AdminPageHead title="Reports" sub={`${rangeNote} · cancelled orders are left out`} />

      <div className={styles.ordersFiltersRow}>
        {/* The period: one button that opens a calendar. It is named after the chosen dates. */}
        <button
          type="button"
          className={`${styles.selPill} ${customOpen ? styles.selOpen : ''}`}
          aria-label="Report period"
          aria-haspopup="dialog"
          aria-expanded={customOpen}
          onClick={() => setCustomOpen((open) => !open)}
        >
          <span className={styles.selIcon}><CalendarIcon width={16} height={16} /></span>
          <span>{periodName(sel)}</span>
        </button>
        <div className={styles.tabsSpacer} />
        <div className={styles.ordersFilterTools}>
          <button type="button" className={styles.pillBtn} onClick={() => exportExcel(report, rangeNote)}>
            <DownloadIcon width={16} height={16} />Excel
          </button>
          <button type="button" className={styles.ctaBtn} onClick={() => exportPdf(report, rangeNote)}>
            <DownloadIcon width={16} height={16} color="var(--brand-yellow)" />PDF
          </button>
        </div>
      </div>

      {customOpen && (
        <PeriodPicker
          anchorSelector='[aria-label="Report period"]'
          value={sel}
          stats={(year) => monthStats(orders, year)}
          onChange={setSel}
          onClose={() => setCustomOpen(false)}
        />
      )}

      <div className={styles.kpis}>
        <div className={`${styles.kpiCard} ${styles.dark}`}>
          <p className={styles.kpiLabel}>Revenue</p>
          <p className={`${styles.kpiValue} ${styles.kpiAccent}`}>{inr(report.revenue)}</p>
          <p className={`${styles.kpiDelta} ${report.revenueDelta > 0 ? styles.kpiUp : ''}`}>
            {report.revenueDelta === null ? `No sales ${period.compare} to compare` : `${report.revenueDelta > 0 ? '+' : ''}${report.revenueDelta}% vs ${period.compare}`}
          </p>
        </div>
        <div className={styles.kpiCard}>
          <p className={styles.kpiLabel}>Orders</p>
          <p className={styles.kpiValue}>{report.orderCount}</p>
          <p className={styles.kpiDelta}>{report.orderDelta >= 0 ? '+' : ''}{report.orderDelta} vs {period.compare}</p>
        </div>
        <div className={styles.kpiCard}>
          <p className={styles.kpiLabel}>Packs sold</p>
          <p className={styles.kpiValue}>{report.pieces}</p>
          <p className={styles.kpiDelta}>{report.bigTwoPct ? `${report.topSize} is ${report.bigTwoPct}% of packs` : 'No packs sold yet'}</p>
        </div>
        <div className={styles.kpiCard}>
          <p className={styles.kpiLabel}>Replacements</p>
          <p className={styles.kpiValue}>{report.exchanges}</p>
          <p className={styles.kpiDelta}>
            {report.exchanges === 0 ? 'None in this period' : `${report.exchangeRate}% of orders`}
          </p>
        </div>
      </div>

      <div className={styles.chartCard}>
        <div className={styles.chartHead}>
          <div>
            <h3>Sales</h3>
            <p className={styles.cardSub}>Paid online vs cash on delivery, ₹</p>
          </div>
          <div className={styles.legend}>
            <span><i className={styles.segInk} />Paid online</span>
            <span><i className={styles.segYellow} />Cash on delivery</span>
          </div>
        </div>

        <div className={styles.plot}>
          <div className={styles.axis}>
            {[1, 0.66, 0.33, 0].map((f) => <span key={f}>{shortInr(Math.round(chartMax * f))}</span>)}
          </div>
          <div className={styles.bars} ref={barsRef}>
            {report.weeks.map((w) => (
              <div key={w.label} className={styles.barGroup}>
                <div className={styles.barPair}>
                  <i
                    className={`${styles.bar} ${styles.barRetail}`}
                    style={{ height: `${chartMax ? (w.online / chartMax) * 100 : 0}%` }}
                    title={`Paid online ${inr(w.online)}`}
                  />
                  <i
                    className={`${styles.bar} ${styles.barCod}`}
                    style={{ height: `${chartMax ? (w.cod / chartMax) * 100 : 0}%` }}
                    title={`Cash on delivery ${inr(w.cod)}`}
                  />
                </div>
                <span className={styles.barLabel}>{w.label}</span>
              </div>
            ))}
          </div>
        </div>

        {slides && <p className={styles.swipeHint}>Swipe sideways to see more ›</p>}

        {!loading && report.orderCount === 0 && <p className={styles.cardNote}>No orders in this period yet.</p>}
      </div>

      <div className={styles.breakdownGrid}>
        <div className={styles.reportCard}>
          <h3>Best sellers</h3>
          {report.bestSellers.map((p, i) => (
            <div key={p.name} className={styles.sellerRow}>
              <span className={`${styles.rankBadge} ${i === 0 ? styles.rankTop : ''}`}>{i + 1}</span>
              <span className={styles.sellerText}>
                <strong>{p.name}</strong>
                <small>{p.qty} pcs</small>
              </span>
              <b>{inr(p.revenue)}</b>
            </div>
          ))}
          {report.bestSellers.length === 0 && <p className={styles.cardNote}>Nothing sold in this period.</p>}
        </div>

        <div className={styles.reportCard}>
          <h3>Pack sizes sold</h3>
          <p className={styles.cardSub}>All products, packs</p>
          {report.sizes.map((s) => <Meter key={s.size} label={s.size} value={s.qty} max={maxSize} />)}
          {report.sizes.length === 0
            ? <p className={styles.cardNote}>Nothing sold in this period.</p>
            : <p className={styles.cardNote}>{report.topSize} packs are {report.bigTwoPct}% of packs sold. Keep these in stock first.</p>}
        </div>

        <div className={styles.reportCard}>
          <h3>Payment methods</h3>
          <p className={styles.cardSub}>Share of orders</p>
          {paidOrders > 0 && (
            <div className={styles.stackBar}>
              {report.payments.map((p, i) => (
                <i key={p.method} className={PAYMENT_TINTS[i % PAYMENT_TINTS.length]} style={{ width: `${p.pct}%` }} />
              ))}
            </div>
          )}
          {report.payments.map((p, i) => (
            <div key={p.method} className={styles.legendRow}>
              <i className={PAYMENT_TINTS[i % PAYMENT_TINTS.length]} />
              <span>{p.method}</span>
              <span className={styles.tabsSpacer} />
              <b>{p.pct}%</b>
            </div>
          ))}
          {report.payments.length === 0 && <p className={styles.cardNote}>No orders in this period.</p>}
        </div>
      </div>

      <div className={styles.breakdownGrid}>
        <div className={styles.reportCard}>
          <h3>Top cities</h3>
          <p className={styles.cardSub}>Share of orders · shows where to set delivery charges</p>
          {report.cities.map((c) => <TrackRow key={c.name} label={c.name} value={`${c.pct}%`} pct={c.pct} />)}
          {report.cities.length === 0 && <p className={styles.cardNote}>No orders in this period.</p>}
        </div>

        <div className={styles.reportCard}>
          <h3>Top customers</h3>
          <p className={styles.cardSub}>By spend in this period</p>
          {report.customers.map((c) => (
            <div key={`${c.name}-${c.city}`} className={styles.trackTop} style={{ marginBottom: 4 }}>
              <div>
                <strong>{c.name}</strong>
                <small>{[c.city, `${c.orders} order${c.orders === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}</small>
              </div>
              <b>{inr(c.spend)}</b>
            </div>
          ))}
          {report.customers.length === 0 && <p className={styles.cardNote}>No customers in this period.</p>}
        </div>

        <div className={styles.reportCard}>
          <h3>Replacements</h3>
          <p className={styles.cardSub}>
            {report.exchanges === 0 ? 'None started in this period' : `${report.exchanges} in this period · started from the order page`}
          </p>
          {report.exchangeReasons.map((r) => (
            <TrackRow key={r.reason} label={r.reason} value={r.count} pct={report.exchanges ? (r.count / report.exchanges) * 100 : 0} />
          ))}
        </div>
      </div>
    </>
  );
}

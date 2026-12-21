import { useMemo, useState } from 'react';
import useAdminOrders from '../useAdminOrders';
import { RANGES, axisTop, buildReport, resolveRange, shortInr } from '../reportData';
import { exportExcel, exportPdf } from '../reportExport';
import { inr } from '../../data/products';
import { todayISO } from '../../data/coupons';
import AdminPageHead from '../AdminPageHead';
import FilterDropdown from '../FilterDropdown';
import DateField from '../DateField';
import { CalendarIcon, DownloadIcon } from '../AdminIcons';
import ui from '../../styles/ui.module.css';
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

export default function AdminReports() {
  const { orders, loading } = useAdminOrders();
  const [range, setRange] = useState('30');
  const [custom, setCustom] = useState({ from: '', to: '' });
  const [customOpen, setCustomOpen] = useState(false);

  const period = useMemo(() => resolveRange(range, custom), [range, custom]);
  const report = useMemo(() => buildReport(orders, period), [orders, period]);

  const chartMax = axisTop(Math.max(...report.weeks.flatMap((w) => [w.online, w.cod]), 0));
  const topSeller = report.bestSellers[0];
  const maxSize = Math.max(...report.sizes.map((s) => s.qty), 0);
  const paidOrders = report.payments.reduce((n, p) => n + p.count, 0);

  const rangeNote = range === 'custom' ? period.label : `${RANGES[range]} · ${period.label}`;

  return (
    <>
      <AdminPageHead title="Reports" sub={`${rangeNote} · cancelled orders are left out`} />

      <div className={styles.ordersFiltersRow}>
        <div className={`${styles.statusTabs} ${styles.desktopOnly}`}>
          {Object.entries(RANGES).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`${styles.statusTab} ${range === key ? styles.statusTabActive : ''}`}
              onClick={() => { setRange(key); setCustomOpen(false); }}
            >
              {label}
            </button>
          ))}
        </div>
        <FilterDropdown
          label="Period"
          value={range}
          onChange={(key) => { setRange(key); setCustomOpen(false); }}
          placeholder="Custom dates"
          options={Object.entries(RANGES).map(([key, label]) => ({ value: key, label }))}
        />
        <button
          type="button"
          className={`${styles.pillBtn} ${range === 'custom' ? styles.pillBtnOn : ''}`}
          onClick={() => setCustomOpen((v) => !v)}
        >
          <CalendarIcon width={16} height={16} />Custom dates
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
        <div className={`${styles.panel} ${styles.customDates}`}>
          <div className={ui.field}>
            <span className={ui.label}>From</span>
            <DateField value={custom.from} ariaLabel="From date" max={custom.to || todayISO()} clearable={false}
              onChange={(from) => setCustom((c) => ({ ...c, from }))} />
          </div>
          <div className={ui.field}>
            <span className={ui.label}>To</span>
            <DateField value={custom.to} ariaLabel="To date" min={custom.from || undefined} max={todayISO()} clearable={false}
              onChange={(to) => setCustom((c) => ({ ...c, to }))} />
          </div>
          <button
            type="button"
            className={ui.btnDark}
            disabled={!custom.from || !custom.to}
            onClick={() => { setRange('custom'); setCustomOpen(false); }}
          >
            Apply
          </button>
        </div>
      )}

      <div className={styles.kpis}>
        <div className={`${styles.kpiCard} ${styles.dark}`}>
          <p className={styles.kpiLabel}>Revenue</p>
          <p className={`${styles.kpiValue} ${styles.kpiAccent}`}>{inr(report.revenue)}</p>
          <p className={`${styles.kpiDelta} ${report.revenueDelta > 0 ? styles.kpiUp : ''}`}>
            {report.revenueDelta === null ? 'No earlier period to compare' : `${report.revenueDelta > 0 ? '+' : ''}${report.revenueDelta}% vs previous period`}
          </p>
        </div>
        <div className={styles.kpiCard}>
          <p className={styles.kpiLabel}>Orders</p>
          <p className={styles.kpiValue}>{report.orderCount}</p>
          <p className={styles.kpiDelta}>{report.orderDelta >= 0 ? '+' : ''}{report.orderDelta} vs previous period</p>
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
            <h3>Sales by week</h3>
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
          <div className={styles.bars}>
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

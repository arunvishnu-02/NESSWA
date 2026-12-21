import { useMemo, useState } from 'react';
import useAdminProducts from '../useAdminProducts';
import { saveProductData } from '../../services/db';
import { variantLabel } from '../../data/products';
import AdminPageHead from '../AdminPageHead';
import { XIcon } from '../AdminIcons';
import ui from '../../styles/ui.module.css';
import styles from '../admin.module.css';
import useOverlayLock from '../useOverlayLock';
import useClosing from '../useClosing';

const LOW_STOCK_MAX = 5;
const totalStock = (p) => Object.values(p.stock ?? {}).reduce((n, q) => n + q, 0);

function RestockModal({ product, onClose: closeNow }) {
  useOverlayLock();
  const [closing, onClose] = useClosing(closeNow);
  const isVariant = product.productType === 'variant';
  const isSingle = product.productType === 'single';
  const [variants, setVariants] = useState(product.variants ?? []);
  const [single, setSingle] = useState(product.stock?.Stock ?? 0);
  const [legacy, setLegacy] = useState(product.stock ?? {});
  const [saving, setSaving] = useState(false);

  const setVariantStock = (i, value) => setVariants((rows) => rows.map((r, idx) => (idx === i ? { ...r, stock: value } : r)));

  const save = async () => {
    setSaving(true);
    if (isVariant) {
      await saveProductData(product.id, { variants: variants.map((v) => ({ ...v, stock: Math.max(0, Number(v.stock) || 0) })) });
    } else if (isSingle) {
      await saveProductData(product.id, { stock: Math.max(0, Number(single) || 0) });
    } else {
      const cleaned = Object.fromEntries(Object.entries(legacy).map(([s, q]) => [s, Math.max(0, Number(q) || 0)]));
      const soldOutSizes = (product.sizes ?? []).filter((s) => (cleaned[s] ?? 0) <= 0);
      await saveProductData(product.id, { stock: cleaned, soldOutSizes });
    }
    setSaving(false);
    onClose();
  };

  return (
    <div className={`${styles.overlay} ${closing ? styles.overlayOut : ''}`} onClick={onClose}>
      <div className={styles.modal} role="dialog" aria-modal="true" aria-label="Restock" onClick={(e) => e.stopPropagation()}>
        <div className={styles.modalHead}>
          <h3>Restock · {product.name}</h3>
          <button type="button" className={styles.iconAction} onClick={onClose}><XIcon width={16} height={16} /></button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxHeight: '55vh', overflowY: 'auto' }}>
          {isVariant && variants.map((v, i) => (
            <label key={v.sku ?? i} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ flex: 1, fontWeight: 700, fontSize: 13 }}>{variantLabel(product, v.options)}</span>
              <input className={ui.input} style={{ maxWidth: 100 }} type="number" min="0" value={v.stock ?? 0} onChange={(e) => setVariantStock(i, e.target.value)} />
            </label>
          ))}
          {isSingle && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ width: 48, fontWeight: 700 }}>Stock</span>
              <input className={ui.input} type="number" min="0" value={single} onChange={(e) => setSingle(e.target.value)} />
            </label>
          )}
          {!isVariant && !isSingle && (product.sizes ?? []).map((s) => (
            <label key={s} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ width: 48, fontWeight: 700 }}>{s}</span>
              <input className={ui.input} type="number" min="0" value={legacy[s] ?? 0} onChange={(e) => setLegacy((st) => ({ ...st, [s]: e.target.value }))} />
            </label>
          ))}
        </div>
        <button type="button" className={`${ui.btnYellow} ${ui.block}`} style={{ marginTop: 18 }} onClick={save} disabled={saving}>
          {saving ? 'Saving…' : 'Save stock'}
        </button>
      </div>
    </div>
  );
}

export default function AdminInventory() {
  const { products, loading } = useAdminProducts();
  const [restocking, setRestocking] = useState(null);
  const [onlyLow, setOnlyLow] = useState(false);

  const lowStockCount = useMemo(
    () => products.reduce((n, p) => n + Object.values(p.stock ?? {}).filter((q) => q > 0 && q <= LOW_STOCK_MAX).length, 0),
    [products],
  );
  const visible = onlyLow ? products.filter((p) => Object.values(p.stock ?? {}).some((q) => q <= LOW_STOCK_MAX)) : products;

  return (
    <>
      <AdminPageHead title="Inventory" sub={`${lowStockCount} size-variants at ${LOW_STOCK_MAX} units or below`}>
        <button type="button" className={onlyLow ? ui.btnDark : ui.btnOutline} onClick={() => setOnlyLow((v) => !v)}>
          {onlyLow ? 'Showing low stock' : 'Show low stock only'}
        </button>
      </AdminPageHead>

      <div className={styles.panel}>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead><tr><th>Product</th><th>Stock by size</th><th>Total units</th><th></th></tr></thead>
            <tbody>
              {visible.map((p) => (
                <tr key={p.id}>
                  <td><strong>{p.name}</strong><div className={styles.pageSub}>{p.categoryLabel}</div></td>
                  <td data-label="Stock by size">
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {Object.entries(p.stock ?? {}).map(([s, q]) => (
                        <span key={s} className={`${styles.statusPill} ${q === 0 ? styles.stCancelled : q <= LOW_STOCK_MAX ? styles.stPlaced : styles.stDelivered}`}>
                          {s}: {q}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td data-label="Total units">{totalStock(p)}</td>
                  <td className={`${styles.cellActions} ${styles.actionsInValueCol}`}><button type="button" className={ui.btnOutline} onClick={() => setRestocking(p)}>Restock</button></td>
                </tr>
              ))}
              {!loading && visible.length === 0 && <tr><td colSpan={4} className={styles.empty}>Nothing to show.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {restocking && <RestockModal product={restocking} onClose={() => setRestocking(null)} />}
    </>
  );
}

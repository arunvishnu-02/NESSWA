import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { deleteProduct, setProductActive } from '../../services/db';
import { useDialog } from '../dialogs';
import useAdminProducts from '../useAdminProducts';
import { categorySlug, deriveCategories, inr } from '../../data/products';
import AdminPageHead from '../AdminPageHead';
import FilterDropdown from '../FilterDropdown';
import { EditIcon, TrashIcon } from '../AdminIcons';
import styles from '../admin.module.css';

const totalStock = (p) => Object.values(p.stock ?? {}).reduce((n, q) => n + q, 0);

export default function AdminProducts() {
  const { products, loading } = useAdminProducts();
  const [cat, setCat] = useState('all');
  // Each switch shows where it was last put, at once, however slow saving is. `value` is that position and
  // `writes` how many saves are still on their way. It is dropped once nothing is on its way and the
  // list itself shows the same value, so the switch can never flick back to an older position.
  const [pending, setPending] = useState({});
  const saves = useRef({});                         // per product: the saves, one after the other
  const shown = (p) => (p.id in pending ? pending[p.id].value : p.active !== false);
  useEffect(() => {
    setPending((m) => {
      const next = { ...m };
      for (const p of products) if (p.id in next && next[p.id].writes === 0 && (p.active !== false) === next[p.id].value) delete next[p.id];
      return Object.keys(next).length === Object.keys(m).length ? m : next;
    });
  }, [products]);
  const dialog = useDialog();

  const categories = useMemo(() => deriveCategories(products), [products]);
  const inCat = (p, slug) => (p.categories ?? []).some((c) => categorySlug(c) === slug);
  const visible = useMemo(() => (cat === 'all' ? products : products.filter((p) => inCat(p, cat))), [products, cat]);

  // Drafts may be saved half-finished, so switching one on here checks it is ready for the shop.
  const toggleActive = async (p) => {
    const publishing = !shown(p);                   // the opposite of what the switch shows right now
    if (publishing) {
      const missing = [
        !(p.categories?.length) && 'a category',
        p.productType !== 'single' && !(p.variants?.length) && 'variants (sizes, colours…)',
      ].filter(Boolean);
      if (missing.length) {
        await dialog.alert({ title: 'Not ready to publish', message: `“${p.name}” needs ${missing.join(' and ')} before it can go on the website. Open it with the pencil and add ${missing.length > 1 ? 'them' : 'it'} first.` });
        return;
      }
    }
    // The switch moves at once, and every tap counts, even while an earlier save is still going. The
    // saves are sent one after the other, so the last tap is the one that wins.
    const drop = () => setPending((m) => { const next = { ...m }; delete next[p.id]; return next; });
    setPending((m) => ({ ...m, [p.id]: { value: publishing, writes: (m[p.id]?.writes ?? 0) + 1 } }));
    saves.current[p.id] = (saves.current[p.id] ?? Promise.resolve()).then(async () => {
      try {
        await setProductActive(p.id, publishing);
        setPending((m) => (m[p.id] ? { ...m, [p.id]: { ...m[p.id], writes: m[p.id].writes - 1 } } : m));
        setTimeout(() => setPending((m) => (m[p.id]?.writes === 0 ? (({ [p.id]: _gone, ...rest }) => rest)(m) : m)), 8000);   // safety
      } catch (err) {
        drop();                                       // a failed save: show the real position again
        await dialog.alert({ title: `Could not ${publishing ? 'publish' : 'hide'} the product`, message: `“${p.name}”: ${err.message || 'please try again'}.` });
      }
    });
  };
  const remove = async (p) => {
    const sure = await dialog.confirm({ title: 'Delete product?', message: `“${p.name}” will be removed from the website and the dashboard. This cannot be undone. To hide it for now instead, switch it off.`, confirmLabel: 'Delete', cancelLabel: 'Keep it', danger: true });
    if (!sure) return;
    await deleteProduct(p.id);
  };

  return (
    <>
      <AdminPageHead title="Products" sub={`${products.length} products · ${categories.length} categories`}>
        <Link to="/admin/products/new" className={styles.ctaBtn}>+ Add product</Link>
      </AdminPageHead>

      <div className={styles.panel}>
        <div className={`${styles.tabs} ${styles.desktopOnly}`}>
          <button type="button" className={`${styles.tab} ${cat === 'all' ? styles.tabActive : ''}`} onClick={() => setCat('all')}>All <span className={styles.tabCount}>{products.length}</span></button>
          {categories.map((c) => (
            <button key={c.slug} type="button" className={`${styles.tab} ${cat === c.slug ? styles.tabActive : ''}`} onClick={() => setCat(c.slug)}>
              {c.name} <span className={styles.tabCount}>{c.count}</span>
            </button>
          ))}
        </div>
        <FilterDropdown
          label="Category"
          value={cat}
          onChange={setCat}
          className={styles.filterDropInPanel}
          options={[{ value: 'all', label: 'All', count: products.length }, ...categories.map((c) => ({ value: c.slug, label: c.name, count: c.count }))]}
        />
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Variants</th><th>Stock</th><th>Active</th><th>Actions</th></tr></thead>
            <tbody>
              {visible.map((p) => {
                const stock = totalStock(p);
                return (
                  <tr key={p.id}>
                    <td><strong>{p.name}</strong></td>
                    <td data-label="Category">{p.categoryLabel}</td>
                    <td data-label="Price">{p.price != null ? inr(p.price) : <span className={styles.pageSub}>not set</span>}{p.oldPrice ? <div className={styles.pageSub}><s>{inr(p.oldPrice)}</s></div> : null}</td>
                    <td data-label="Variants">{p.productType === 'single' ? 'Single product' : (p.attributes ?? []).map((a) => `${a.values.length} ${a.name.toLowerCase()}`).join(' · ') || `${p.variants?.length ?? 0} variants`}</td>
                    <td data-label="Stock">{stock <= 5 && stock > 0 ? <span className={`${styles.statusPill} ${styles.stCancelled}`}>{stock} units</span> : stock === 0 ? <span className={styles.pageSub}>Out of stock</span> : `${stock} units`}</td>
                    <td data-label="Active">
                      <button type="button" role="switch" aria-checked={shown(p)}
                        className={`${styles.switch} ${shown(p) ? styles.switchOn : ''}`}
                        aria-label="Toggle active" title={shown(p) ? 'Shown on the website. Click to hide it.' : 'Hidden from the website. Click to show it.'}
                        aria-busy={p.id in pending || undefined} onClick={() => toggleActive(p)}><i /></button>
                    </td>
                    <td className={`${styles.cellActions} ${styles.actionsTopRight}`}>
                      <div className={styles.rowActions}>
                        <Link to={`/admin/products/${p.id}/edit`} className={styles.iconAction} aria-label="Edit"><EditIcon width={16} height={16} /></Link>
                        <button type="button" className={styles.iconAction} aria-label="Delete" onClick={() => remove(p)}><TrashIcon width={16} height={16} /></button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!loading && visible.length === 0 && <tr><td colSpan={7} className={styles.empty}>No products in this category yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

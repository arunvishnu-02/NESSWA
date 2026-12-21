import { useState } from 'react';
import AdminPageHead from '../AdminPageHead';
import ImageSheet from '../ImageSheet';
import { deleteProductImage, uploadProductImage } from '../adminApi';
import { PlusIcon, TrashIcon, XIcon } from '../AdminIcons';
import useStoreSettings from '../useStoreSettings';
import { useProducts } from '../../context/ProductsContext';
import { categorySlug, deriveCategories } from '../../data/products';
import ui from '../../styles/ui.module.css';
import styles from '../admin.module.css';

// Category tiles on the homepage's "Shop by category" section show one of these photos when set,
// and fall back to a plain colour tile otherwise. A category only shows on the storefront once
// it has at least one product — this page also lets the owner create a category ahead of adding
// products, so it's ready to pick from /admin/products and already has its photo set.
export default function AdminCategories() {
  const { settings, loading, save } = useStoreSettings();
  const { products } = useProducts();
  const [sheet, setSheet] = useState(null); // null | category slug being edited
  const [uploading, setUploading] = useState(false);
  const [busySlug, setBusySlug] = useState(null);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');

  if (loading) return null;
  const images = settings.categoryImages ?? {};
  const list = settings.categoryList ?? [];

  // Union of categories live products actually carry (with their real product count) and ones
  // the owner pre-created here with no products yet (count 0).
  const live = deriveCategories(products);
  const categories = [...live];
  for (const c of list) {
    if (!categories.some((x) => x.slug === c.slug)) categories.push({ ...c, count: 0 });
  }
  categories.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  const pickImage = async (file) => {
    if (!file || !file.type.startsWith('image/')) return;
    if (file.size > 5 * 1024 * 1024) return;
    setUploading(true);
    try {
      const old = images[sheet];
      const image = await uploadProductImage(file);
      await save({ ...settings, categoryImages: { ...images, [sheet]: image } });
      if (old?.path) await deleteProductImage(old.path);
    } finally {
      setUploading(false);
      setSheet(null);
    }
  };

  const removeImage = async (slug) => {
    const old = images[slug];
    setBusySlug(slug);
    const next = { ...images };
    delete next[slug];
    await save({ ...settings, categoryImages: next });
    if (old?.path) await deleteProductImage(old.path);
    setBusySlug(null);
  };

  const addCategory = async (e) => {
    e.preventDefault();
    const name = draft.trim();
    if (!name) { setError('Enter a category name.'); return; }
    const slug = categorySlug(name);
    if (!slug) { setError('Use letters or numbers in the name.'); return; }
    if (categories.some((c) => c.slug === slug)) { setError('That category already exists.'); return; }
    setError('');
    await save({ ...settings, categoryList: [...list, { name, slug }] });
    setDraft('');
    setAdding(false);
  };

  // Only a category the owner created here with no products yet can be deleted outright — one
  // carried by real products goes away on its own once no product uses it any more.
  const deleteCategory = async (slug) => {
    setBusySlug(slug);
    const old = images[slug];
    const nextImages = { ...images };
    delete nextImages[slug];
    await save({ ...settings, categoryList: list.filter((c) => c.slug !== slug), categoryImages: nextImages });
    if (old?.path) await deleteProductImage(old.path);
    setBusySlug(null);
  };

  return (
    <>
      <AdminPageHead title="Categories" sub="Photos for the homepage's Shop by category tiles">
        <button type="button" className={ui.btnYellow} onClick={() => { setAdding(true); setError(''); }}>
          <PlusIcon width={16} height={16} /> Add category
        </button>
      </AdminPageHead>

      {adding && (
        <form className={styles.reportCard} onSubmit={addCategory} noValidate style={{ display: 'flex', gap: 12, alignItems: 'flex-end' }}>
          <label className={ui.field} style={{ flex: 1 }}>
            <span className={ui.label}>Category name</span>
            <input className={`${ui.input} ${error ? styles.inputBad : ''}`} autoFocus maxLength={30} value={draft} onChange={(e) => { setDraft(e.target.value); setError(''); }} placeholder="e.g. Pickles" />
            {error && <span className={styles.fieldWarn} role="alert">{error}</span>}
          </label>
          <button type="submit" className={ui.btnYellow}>Add</button>
          <button type="button" className={styles.ghostBtn} onClick={() => { setAdding(false); setDraft(''); setError(''); }}>
            <XIcon width={14} height={14} />
          </button>
        </form>
      )}
      {error && !adding && <p className={ui.error}>{error}</p>}

      <div className={styles.reportCard}>
        {categories.length === 0 ? (
          <p className={styles.cardSub}>No categories yet — add one above, or set a product's Category in /admin/products.</p>
        ) : (
          categories.map((c) => (
            <div key={c.slug} className={styles.settingRow}>
              <div className={styles.bulkImageRow}>
                <button type="button" className={styles.imgPickBtn} onClick={() => setSheet(c.slug)}>
                  {images[c.slug] ? <img src={images[c.slug].url} alt="" /> : <PlusIcon width={14} height={14} />}
                </button>
                <div>
                  <strong>{c.name}</strong>
                  <small>{c.count > 0 ? `${c.count} ${c.count === 1 ? 'product' : 'products'}` : 'No products yet — not shown on the homepage until it has one'}</small>
                </div>
              </div>
              <div className={styles.bulkImageRow}>
                <button type="button" className={styles.ghostBtnDark} disabled={busySlug === c.slug} onClick={() => setSheet(c.slug)}>
                  {images[c.slug] ? 'Replace' : 'Upload'}
                </button>
                {images[c.slug] && (
                  <button type="button" className={styles.ghostBtn} disabled={busySlug === c.slug} onClick={() => removeImage(c.slug)}>
                    {busySlug === c.slug ? 'Removing…' : 'Remove'}
                  </button>
                )}
                {c.count === 0 && (
                  <button type="button" className={styles.ghostBtn} aria-label={`Delete category ${c.name}`} disabled={busySlug === c.slug} onClick={() => deleteCategory(c.slug)}>
                    <TrashIcon width={14} height={14} />
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {sheet && (
        <ImageSheet
          title="Category image"
          uploading={uploading}
          current={images[sheet] ?? null}
          onUpload={pickImage}
          onRemove={images[sheet] ? () => { removeImage(sheet); setSheet(null); } : undefined}
          onClose={() => setSheet(null)}
        />
      )}
    </>
  );
}

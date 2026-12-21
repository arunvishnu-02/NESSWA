import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import useAdminProducts from '../useAdminProducts';
import useStoreSettings from '../useStoreSettings';
import AdminPageHead from '../AdminPageHead';
import AttributeSheet from '../AttributeSheet';
import ImageSheet from '../ImageSheet';
import { deleteProduct, saveProduct } from '../../services/db';
import { deleteProductImage, uploadProductImage } from '../adminApi';
import { useDialog } from '../dialogs';
import {
  buildCombinations, categoryCode, deriveCategories, isColourAttribute, makeSku, optionsKey, swatchFor, variantLabel,
} from '../../data/products';
import { ArrowLeftIcon, EyeIcon, PlusIcon, SaveIcon, SendIcon, TrashIcon, XIcon } from '../AdminIcons';
import ui from '../../styles/ui.module.css';
import styles from '../admin.module.css';
import useScrollLock from '../useScrollLock';
import { Warn, badClass } from '../formBits';
import SuggestInput from '../SuggestInput';

const slugify = (s) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
const PREVIEW_ROWS = 5;
const FIX_FIELDS = 'Fix the highlighted fields.';

const BLANK = {
  name: '', productType: 'variant', brand: 'NESSWA', shortDescription: '', fullDescription: '',
  categories: [], tags: [], images: [], active: false, bestSeller: false,
  price: '', stock: '', attributes: [], variants: [],
};

const blankVariant = (options, categoryLabel, attributes) => ({
  options,
  sku: makeSku(categoryLabel, { attributes }, options),
  price: '',
  sellingPrice: '',
  stock: 0,
  show: true,
  image: null,
});

export default function AdminProductForm() {
  const dialog = useDialog();
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const { products, loading } = useAdminProducts();
  const { settings } = useStoreSettings();
  const existing = editing ? products.find((p) => p.id === id) : null;
  const categorySuggestions = [
    ...new Set([...deriveCategories(products).map((c) => c.name), ...(settings?.categoryList ?? []).map((c) => c.name)]),
  ];

  const [form, setForm] = useState(BLANK);
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [tagDraft, setTagDraft] = useState('');
  const [categoryDraft, setCategoryDraft] = useState('');
  const [bulkPrice, setBulkPrice] = useState('');
  const [bulkSellingPrice, setBulkSellingPrice] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [sheet, setSheet] = useState(null); // null | { kind: 'attribute' } | { kind: 'values', attribute }
  const [imageSheet, setImageSheet] = useState(null); // null | 'single' | 'bulk'
  const [imgPickerKey, setImgPickerKey] = useState(null);
  // A variant's image picker: the page does not scroll while it is open, and a click outside it
  // or Esc closes it (its own button still toggles it).
  const imgPickerRef = useRef(null);
  useScrollLock(imgPickerKey != null, imgPickerRef);
  useEffect(() => {
    if (imgPickerKey == null) return undefined;
    const away = (e) => {
      if (imgPickerRef.current?.contains(e.target) || e.target.closest?.('[data-img-picker-toggle]')) return;
      setImgPickerKey(null);
    };
    const esc = (e) => { if (e.key === 'Escape') setImgPickerKey(null); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [imgPickerKey]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  // Field problems from the last save attempt. Each one shows on its field until that field is
  // fixed — typing a name, changing the slug, adding a category or variants, or switching to Draft.
  const [fieldErrors, setFieldErrors] = useState({});
  const warn = {
    name: form.name.trim() ? '' : (fieldErrors.name ?? ''),
    slug: slug === fieldErrors.slugValue ? (fieldErrors.slug ?? '') : '',
    categories: form.active && !form.categories.length ? (fieldErrors.categories ?? '') : '',
    variants: form.active && form.productType === 'variant' && !form.variants.length ? (fieldErrors.variants ?? '') : '',
  };
  const anyWarn = Boolean(warn.name || warn.slug || warn.categories || warn.variants);
  // "Fix the highlighted fields" goes away with the last warning; a save error from the server stays.
  const shownError = error === FIX_FIELDS && !anyWarn ? '' : error;

  useEffect(() => {
    if (!existing) return;
    setForm({
      name: existing.name ?? '',
      productType: existing.productType ?? 'variant',
      brand: existing.brand ?? 'NESSWA',
      shortDescription: existing.shortDescription ?? '',
      fullDescription: existing.fullDescription ?? '',
      categories: existing.categories ?? [],
      tags: existing.tags ?? [],
      images: existing.images ?? [],
      active: existing.active !== false,
      bestSeller: Boolean(existing.bestSeller),
      price: existing.price ?? '',
      stock: existing.productType === 'single' ? (existing.stock?.Stock ?? '') : '',
      attributes: existing.attributes ?? [],
      variants: existing.variants ?? [],
    });
    setSlug(existing.slug ?? '');
    setSlugEdited(true);
  }, [existing]);

  // SKUs embed the first category's code, so they're regenerated whenever the categories or the
  // attributes change rather than stored by hand.
  const categoryLabel = (form.categories[0] ?? '').toUpperCase();

  const withSkus = (variants, attributes, label) =>
    variants.map((v) => ({ ...v, sku: makeSku(label, { attributes }, v.options) }));

  const patch = (next) => setForm((f) => ({ ...f, ...next }));

  const setName = (name) => {
    patch({ name });
    if (!slugEdited) setSlug(slugify(name));
  };

  const setCategories = (categories) =>
    setForm((f) => ({ ...f, categories, variants: withSkus(f.variants, f.attributes, (categories[0] ?? '').toUpperCase()) }));

  // ---- attributes -------------------------------------------------------
  // Variants are the cross product of the attribute values. Adding values only creates the
  // combinations that involve them, so a row deleted from the table stays deleted.

  const addAttribute = (names) => setForm((f) => {
    const fresh = names
      .filter((n) => !f.attributes.some((a) => a.name.toLowerCase() === n.toLowerCase()))
      .map((name) => ({ name, values: [] }));
    return { ...f, attributes: [...f.attributes, ...fresh] };
  });

  const removeAttribute = (name) => setForm((f) => {
    const attributes = f.attributes.filter((a) => a.name !== name);
    if (!attributes.length) return { ...f, attributes, variants: [] };
    const seen = new Set();
    const variants = [];
    for (const v of f.variants) {
      const { [name]: _dropped, ...options } = v.options;
      const key = optionsKey(options);
      if (seen.has(key)) continue;
      seen.add(key);
      variants.push({ ...v, options });
    }
    return { ...f, attributes, variants: withSkus(variants, attributes, categoryLabel) };
  });

  const addValues = (attrName, values) => setForm((f) => {
    const attributes = f.attributes.map((a) => (
      a.name === attrName
        ? { ...a, values: [...a.values, ...values.filter((v) => !a.values.includes(v))] }
        : a
    ));
    const fresh = values.filter((v) => !f.attributes.find((a) => a.name === attrName)?.values.includes(v));
    if (!fresh.length) return { ...f, attributes };

    // Recompute the full combination set across every attribute (not just this one's new
    // values) — adding a brand-new attribute makes every pre-existing variant incomplete, so
    // those have to be replaced by the fuller combos rather than left dangling alongside them.
    const targetCombos = buildCombinations(attributes);
    const existingByKey = new Map(f.variants.map((v) => [optionsKey(v.options), v]));
    const variants = targetCombos.map((options) => (
      existingByKey.get(optionsKey(options)) ?? blankVariant(options, categoryLabel, attributes)
    ));
    return { ...f, attributes, variants };
  });

  const removeValue = (attrName, value) => setForm((f) => {
    const attributes = f.attributes.map((a) => (a.name === attrName ? { ...a, values: a.values.filter((v) => v !== value) } : a));
    const variants = f.variants.filter((v) => v.options[attrName] !== value);
    return { ...f, attributes, variants };
  });

  const updateVariant = (key, field, value) => setForm((f) => ({
    ...f,
    variants: f.variants.map((v) => (optionsKey(v.options) === key ? { ...v, [field]: value } : v)),
  }));

  const removeVariant = (key) => setForm((f) => ({ ...f, variants: f.variants.filter((v) => optionsKey(v.options) !== key) }));

  const applyBulkPrice = () => {
    if (bulkPrice === '') return;
    setForm((f) => ({ ...f, variants: f.variants.map((v) => ({ ...v, price: bulkPrice })) }));
  };
  const applyBulkSellingPrice = () => {
    if (bulkSellingPrice === '') return;
    setForm((f) => ({ ...f, variants: f.variants.map((v) => ({ ...v, sellingPrice: bulkSellingPrice })) }));
  };

  // ---- categories & tags & images ----------------------------------------

  // No predefined category list — typing a new name here is how one gets created; a category that
  // ends up on no product at all simply stops appearing anywhere (see deriveCategories).
  const addCategory = () => {
    const c = categoryDraft.trim();
    setCategoryDraft('');
    if (!c || form.categories.some((x) => x.toLowerCase() === c.toLowerCase())) return;
    setCategories([...form.categories, c]);
  };
  const removeCategory = (c) => setCategories(form.categories.filter((x) => x !== c));

  const addTag = () => {
    const t = tagDraft.trim();
    setTagDraft('');
    if (!t || form.tags.includes(t)) return;
    patch({ tags: [...form.tags, t] });
  };
  const removeTag = (t) => patch({ tags: form.tags.filter((x) => x !== t) });

  // One common photo for the product. For a variant product it also becomes every variant's
  // image — the per-row picker in the variant table still lets an individual row override it.
  const setCommonImage = async (file, applyToVariants) => {
    if (!file || !file.type.startsWith('image/')) return;
    if (file.size > 5 * 1024 * 1024) { setError('Image is larger than 5 MB.'); return; }
    setUploading(true);
    setError('');
    try {
      const old = form.images[0];
      const image = await uploadProductImage(file);
      setForm((f) => ({
        ...f,
        images: [image],
        variants: applyToVariants ? f.variants.map((v) => ({ ...v, image })) : f.variants,
      }));
      if (old?.path) await deleteProductImage(old.path);
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  };
  const removeCommonImage = async () => {
    const old = form.images[0];
    patch({ images: [] });
    if (old?.path) await deleteProductImage(old.path);
  };
  const pickImage = async (file) => {
    await setCommonImage(file, imageSheet === 'bulk');
    setImageSheet(null);
  };

  // ---- save -------------------------------------------------------------

  // A draft only needs a name, so a half-finished product can be put aside and finished later.
  // Publishing (Status switched on) still needs a category and, for variant products, variants.
  const fail = (msg) => {
    setError(msg);
    requestAnimationFrame(() => document.getElementById('product-form-error')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  };

  const save = async (e) => {
    e.preventDefault();
    // A category or tag typed into its box but not yet added with Enter still counts.
    const pendingCategory = categoryDraft.trim();
    const categories = pendingCategory && !form.categories.some((c) => c.toLowerCase() === pendingCategory.toLowerCase())
      ? [...form.categories, pendingCategory] : form.categories;
    const pendingTag = tagDraft.trim();
    const tags = pendingTag && !form.tags.includes(pendingTag) ? [...form.tags, pendingTag] : form.tags;
    // A name with no Latin letters gives an empty slug; a draft still needs an address to save under.
    const finalSlug = slug.trim() || (form.active ? '' : `product-${Date.now().toString(36)}`);

    // The slug is the product's id: a new product must not reuse one, or it would replace that product.
    const clash = finalSlug && products.find((p) => p.id !== existing?.id && (p.slug === finalSlug || (!existing && p.id === finalSlug)));
    // Each problem is shown on its own field (red edge + message under it); see `warn` below.
    const errs = {
      name: !form.name.trim() ? 'Enter a product name.' : '',
      slug: !finalSlug ? 'Enter a URL slug.' : clash ? `Already used by “${clash.name}”. Change the slug.` : '',
      slugValue: slug,
      categories: form.active && !categories.length ? 'Add at least one category to publish, or switch Status to Draft.' : '',
      variants: form.active && form.productType === 'variant' && form.variants.length === 0
        ? 'Add an attribute and at least one value to publish, or switch Status to Draft.' : '',
    };
    if (errs.name || errs.slug || errs.categories || errs.variants) {
      setFieldErrors(errs);
      setError(FIX_FIELDS);
      requestAnimationFrame(() => {
        const first = document.querySelector('[data-field-invalid="true"]');
        first?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        first?.querySelector?.('input')?.focus({ preventScroll: true });
        if (first?.tagName === 'INPUT') first.focus({ preventScroll: true });
      });
      return;
    }
    setFieldErrors({});

    if (categories !== form.categories) { patch({ categories }); setCategoryDraft(''); }
    if (tags !== form.tags) { patch({ tags }); setTagDraft(''); }
    if (finalSlug !== slug) setSlug(finalSlug);

    setSaving(true);
    setError('');
    const product = {
      id: existing?.id ?? finalSlug,
      slug: finalSlug,
      name: form.name.trim(),
      productType: form.productType,
      brand: form.brand.trim() || 'NESSWA',
      shortDescription: form.shortDescription.trim(),
      fullDescription: form.fullDescription.trim(),
      categories,
      category: categories[0] ?? '',
      categoryLabel: categories.join(', '),
      tags,
      images: form.images,
      active: form.active,
      bestSeller: form.bestSeller,
      ...(existing?.oldPrice != null ? { oldPrice: existing.oldPrice } : {}),
      ...(existing?.badge ? { badge: existing.badge } : {}),
      // The website colours each product card with its own tint; keep it across edits.
      ...(existing?.tint ? { tint: existing.tint } : {}),
      ...(form.productType === 'single'
        ? { price: form.price === '' ? 0 : Number(form.price), stock: Math.max(0, Number(form.stock) || 0), attributes: [], variants: [] }
        : {
          attributes: form.attributes,
          variants: form.variants.map((v) => ({
            ...v,
            price: v.price === '' ? 0 : Number(v.price),
            sellingPrice: v.sellingPrice === '' || v.sellingPrice == null ? null : Number(v.sellingPrice),
            stock: Math.max(0, Number(v.stock) || 0),
          })),
        }),
    };
    try {
      await saveProduct(product);
      navigate('/admin/products');
    } catch (err) {
      console.error('[product] save failed', err);
      fail(err.message || 'Could not save the product. Try again.');
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!existing) return;
    const sure = await dialog.confirm({ title: 'Delete product?', message: `“${existing.name}” will be removed from the website and the dashboard. This cannot be undone.`, confirmLabel: 'Delete', cancelLabel: 'Keep it', danger: true });
    if (!sure) return;
    for (const image of form.images) if (image.path) await deleteProductImage(image.path);
    await deleteProduct(existing.id);
    navigate('/admin/products');
  };

  const shown = showAll ? form.variants : form.variants.slice(0, PREVIEW_ROWS);
  const matrix = form.attributes.filter((a) => a.values.length).map((a) => `${a.values.length} ${a.name.toLowerCase()}`).join(' × ');
  const singleSku = `NW-${categoryCode(categoryLabel)}-STD`;
  const previewUrl = slug.trim() ? `/product/${slug.trim()}` : null;

  if (editing && !loading && !existing) return <Navigate to="/admin/products" replace />;

  return (
    <>
      <Link to="/admin/products" className={styles.pageSub} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginBottom: 14 }}>
        <ArrowLeftIcon width={14} height={14} />Back to products
      </Link>

      <AdminPageHead
        title={editing ? 'Edit product' : 'Add product'}
        sub={`Products / ${editing ? (existing?.name ?? '…') : 'New product'}`}
      />

      <form onSubmit={save} noValidate>
        <div className={styles.formLayout}>
          <div className={styles.formMain}>
            <div className={styles.panel}>
              <div className={styles.panelHead}><h3>Basic details</h3></div>
              <div className={styles.panelBody} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                <label className={ui.field}><span className={ui.label}>Product name</span>
                  <input className={`${ui.input} ${badClass(warn.name)}`} value={form.name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Thennattu Mutton Masala"
                    aria-invalid={warn.name ? 'true' : undefined} data-field-invalid={warn.name ? 'true' : undefined} />
                  <Warn msg={warn.name} />
                </label>

                <div className={ui.field}>
                  <span className={ui.label}>Product type</span>
                  <div className={styles.typeGrid}>
                    <button type="button" className={`${styles.typeCard} ${form.productType === 'single' ? styles.typeCardOn : ''}`} onClick={() => patch({ productType: 'single' })}>
                      <strong>Single product</strong><span>One price and one stock count</span>
                    </button>
                    <button type="button" className={`${styles.typeCard} ${form.productType === 'variant' ? styles.typeCardOn : ''}`} onClick={() => patch({ productType: 'variant' })}>
                      <strong>Product with variants</strong><span>Sizes, colours or other attributes</span>
                    </button>
                  </div>
                </div>

                <div className={styles.formGrid}>
                  <label className={ui.field}><span className={ui.label}>Brand</span>
                    <input className={ui.input} value={form.brand} onChange={(e) => patch({ brand: e.target.value })} />
                  </label>
                  <label className={ui.field}><span className={ui.label}>URL slug</span>
                    <span className={`${ui.input} ${styles.slugField} ${badClass(warn.slug)}`} data-field-invalid={warn.slug ? 'true' : undefined}>
                      <span>{window.location.host}/product/</span>
                      <input value={slug} onChange={(e) => { setSlug(slugify(e.target.value)); setSlugEdited(true); }} placeholder="(filled from the name)" aria-invalid={warn.slug ? 'true' : undefined} />
                    </span>
                    <Warn msg={warn.slug} />
                  </label>
                </div>

                <label className={ui.field}><span className={ui.label}>Short description</span>
                  <textarea className={ui.input} rows={2} maxLength={160} value={form.shortDescription} onChange={(e) => patch({ shortDescription: e.target.value })} placeholder="One or two lines shown under the price." />
                  <span className={styles.pageSub}>Shown under the price on the product page · {form.shortDescription.length} / 160 characters</span>
                </label>

                <label className={ui.field}><span className={ui.label}>Full description</span>
                  <textarea className={ui.input} rows={6} value={form.fullDescription} onChange={(e) => patch({ fullDescription: e.target.value })} placeholder="A heading, a paragraph, then ✓ points — one per line." />
                  <span className={styles.pageSub}>Shown in the Description tab on the product page. Use a heading, a paragraph and ✓ points.</span>
                </label>
              </div>
            </div>

          </div>

          <div className={styles.formSide}>
            <div className={styles.sideActions}>
              <button type="submit" className={`${ui.btnDark} ${ui.block}`} disabled={saving}>
                {editing ? <SaveIcon width={16} height={16} /> : <SendIcon width={16} height={16} />}
                {saving ? 'Saving…' : editing ? 'Save changes' : form.active ? 'Publish product' : 'Save as draft'}
              </button>
              {shownError && <p id="product-form-error" className={ui.error} role="alert" style={{ fontSize: 13 }}>{shownError}</p>}
              {editing && (
                <button type="button" className={`${ui.btnOutline} ${ui.block}`} onClick={remove}>
                  <TrashIcon width={16} height={16} />Delete product
                </button>
              )}
            </div>

            <div className={`${styles.panel} ${styles.statusPanel}`}>
              <div className={styles.panelHead}><h3>Status</h3></div>
              <div className={styles.panelBody}>
                <div className={styles.statusRow}>
                  <div>
                    <strong>{form.active ? 'Published' : 'Draft'}</strong>
                    <small>{form.active ? `Visible on ${window.location.host}` : 'Not visible until you publish'}</small>
                  </div>
                  <button type="button" className={`${styles.switch} ${form.active ? styles.switchOn : ''}`} aria-label="Toggle published" onClick={() => patch({ active: !form.active })}><i /></button>
                </div>
                <div className={styles.statusRow}>
                  <div>
                    <strong>Show in “Top selling”</strong>
                    <small>Home page best sellers</small>
                  </div>
                  <button type="button" className={`${styles.switch} ${form.bestSeller ? styles.switchOn : ''}`} aria-label="Toggle top selling" onClick={() => patch({ bestSeller: !form.bestSeller })}><i /></button>
                </div>
                <button type="button" className={`${ui.btnOutline} ${ui.block}`} style={{ marginTop: 14 }} disabled={!previewUrl}
                  onClick={() => window.open(previewUrl, '_blank')}>
                  <EyeIcon width={16} height={16} />{editing ? 'View on store' : 'Preview on store'}
                </button>
              </div>
            </div>

            <div className={`${styles.panel} ${styles.orgPanel}`}>
              <div className={styles.panelHead}><h3>Organisation</h3></div>
              <div className={styles.panelBody} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <label className={ui.field}><span className={ui.label}>Category</span>
                  <div className={`${styles.tagInput} ${badClass(warn.categories)}`} data-field-invalid={warn.categories ? 'true' : undefined}>
                    {form.categories.map((c) => (
                      <span key={c} className={styles.tagChip}>{c}
                        <button type="button" aria-label={`Remove category ${c}`} onClick={() => removeCategory(c)}><XIcon width={11} height={11} /></button>
                      </span>
                    ))}
                    <SuggestInput value={categoryDraft} onChange={setCategoryDraft} options={categorySuggestions} wrapClassName={styles.suggestInTags}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addCategory(); } }}
                      placeholder="Type a category and press Enter" />
                  </div>
                  <Warn msg={warn.categories} />
                </label>
                <label className={ui.field}><span className={ui.label}>Tags</span>
                  <div className={styles.tagInput}>
                    {form.tags.map((t) => (
                      <span key={t} className={styles.tagChip}>{t}
                        <button type="button" aria-label={`Remove tag ${t}`} onClick={() => removeTag(t)}><XIcon width={11} height={11} /></button>
                      </span>
                    ))}
                    <input value={tagDraft} onChange={(e) => setTagDraft(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag(); } }}
                      placeholder="Type a tag and press Enter" />
                  </div>
                </label>
              </div>
            </div>
          </div>

          <div className={styles.formFull}>
            {form.productType === 'single' ? (
              <div className={styles.panel}>
                <div className={styles.panelHead}><h3>Pricing & stock</h3></div>
                <div className={styles.panelBody}>
                  <div className={styles.formGrid3}>
                    <label className={ui.field}><span className={ui.label}>Price (₹)</span>
                      <input className={ui.input} type="number" min="0" value={form.price} onChange={(e) => patch({ price: e.target.value })} placeholder="e.g. 699" />
                    </label>
                    <label className={ui.field}><span className={ui.label}>Stock</span>
                      <input className={ui.input} type="number" min="0" value={form.stock} onChange={(e) => patch({ stock: e.target.value })} placeholder="0" />
                    </label>
                    <label className={ui.field}><span className={ui.label}>SKU</span>
                      <input className={ui.input} value={singleSku} disabled />
                    </label>
                  </div>
                  <div className={ui.field} style={{ marginTop: 16 }}><span className={ui.label}>Image</span>
                    <div className={styles.bulkImageRow}>
                      <button type="button" className={styles.imgPickBtn} onClick={() => setImageSheet('single')}>
                        {form.images[0] ? <img src={form.images[0].url} alt="" /> : <PlusIcon width={14} height={14} />}
                      </button>
                      <button type="button" className={styles.ghostBtnDark} onClick={() => setImageSheet('single')}>
                        {form.images[0] ? 'Replace' : 'Upload'}
                      </button>
                      {form.images[0] && (
                        <button type="button" className={styles.ghostBtn} onClick={removeCommonImage}>Remove</button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className={`${styles.variantsPanel} ${badClass(warn.variants)}`} data-field-invalid={warn.variants ? 'true' : undefined}>
                <div className={styles.variantsHead}>
                  <h3>Variants</h3>
                  <div className={styles.spacer} />
                  <button type="button" className={styles.ghostBtn} onClick={() => setSheet({ kind: 'attribute' })}>
                    <PlusIcon width={14} height={14} />Add attribute
                  </button>
                </div>
                <Warn msg={warn.variants} />

                {form.attributes.length === 0 && (
                  <p className={styles.attrEmpty}>
                    No attributes yet. Add one (usually Size, with values like 50g and 500g), then add its values.
                    Every combination becomes a variant with its own price, stock and Show toggle.
                  </p>
                )}

                {form.attributes.map((attr) => (
                  <div key={attr.name} className={styles.attrGroup}>
                    <div className={styles.attrLabelRow}>
                      <span>{attr.name}</span>
                      <div className={styles.spacer} />
                      <button type="button" className={styles.ghostBtn} onClick={() => removeAttribute(attr.name)}>
                        <TrashIcon width={14} height={14} />Remove
                      </button>
                      <button type="button" className={styles.ghostBtnDark} onClick={() => setSheet({ kind: 'values', attribute: attr.name })}>
                        <PlusIcon width={14} height={14} />Add {attr.name.toLowerCase()}
                      </button>
                    </div>
                    <div className={styles.attrRow}>
                      {attr.values.length === 0 && <span className={styles.attrEmpty}>No values yet.</span>}
                      {attr.values.map((value) => (
                        <span key={value} className={styles.attrChip}>
                          {isColourAttribute(attr.name) && <i className={styles.attrSwatch} style={{ background: swatchFor(value) }} />}
                          {value}
                          <button type="button" aria-label={`Remove ${value}`} onClick={() => removeValue(attr.name, value)}>
                            <XIcon width={12} height={12} />
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}

                {form.variants.length > 0 && (
                  <>
                    <div className={styles.bulkApplyPanel}>
                      <h4>Apply to all variants</h4>
                      <div className={styles.bulkApplyCols}>
                        <div className={styles.bulkApplyCol}>
                          <span className={styles.bulkApplyLabel}>Image</span>
                          <div className={styles.bulkImageRow}>
                            <button type="button" className={styles.imgPickBtn} onClick={() => setImageSheet('bulk')}>
                              {form.images[0] ? <img src={form.images[0].url} alt="" /> : <PlusIcon width={14} height={14} />}
                            </button>
                            <button type="button" className={styles.ghostBtnDark} onClick={() => setImageSheet('bulk')}>
                              {form.images[0] ? 'Replace' : 'Upload'}
                            </button>
                            {form.images[0] && (
                              <button type="button" className={styles.ghostBtn} onClick={removeCommonImage}>Remove</button>
                            )}
                          </div>
                        </div>
                        <div className={styles.bulkApplyCol}>
                          <div className={styles.bulkApplyRow}>
                            <span className={styles.bulkApplyLabel}>Price</span>
                            <input className={styles.priceAllInput} type="number" min="0" value={bulkPrice}
                              onChange={(e) => setBulkPrice(e.target.value)} placeholder="₹ 0" />
                            <button type="button" className={styles.ghostBtnDark} onClick={applyBulkPrice}>Apply to all</button>
                          </div>
                          <div className={styles.bulkApplyRow}>
                            <span className={styles.bulkApplyLabel}>Selling price</span>
                            <input className={styles.priceAllInput} type="number" min="0" value={bulkSellingPrice}
                              onChange={(e) => setBulkSellingPrice(e.target.value)} placeholder="₹ 0" />
                            <button type="button" className={styles.ghostBtnDark} onClick={applyBulkSellingPrice}>Apply to all</button>
                          </div>
                        </div>
                      </div>
                    </div>
                    <p className={styles.variantsNote}>Change any variant’s image, price or stock individually in the table below.</p>

                    <div className={styles.variantTable}>
                      <div className={`${styles.variantRow} ${styles.variantHead}`}>
                        <span className={styles.colImage}>IMAGE</span>
                        <span className={styles.colName}>VARIANT</span>
                        <span className={styles.colSku}>SKU</span>
                        <span className={styles.colPrice}>PRICE</span>
                        <span className={styles.colPrice}>SELLING PRICE</span>
                        <span className={styles.colStock}>STOCK</span>
                        <span className={styles.colShow}>SHOW</span>
                        <span className={styles.colActions} />
                      </div>
                      {shown.map((v) => {
                        const key = optionsKey(v.options);
                        const zero = Number(v.stock) === 0;
                        return (
                          <div key={key} className={`${styles.variantRow} ${v.show === false ? styles.rowHidden : ''}`}>
                            <span className={styles.colImage} style={{ position: 'relative' }}>
                              <button
                                type="button"
                                className={styles.imgPickBtn}
                                disabled={form.images.length === 0}
                                title={form.images.length === 0 ? 'Upload product images first' : 'Pick an image for this variant'}
                                data-img-picker-toggle=""
                                onClick={() => setImgPickerKey((k) => (k === key ? null : key))}
                              >
                                {v.image?.url ? <img src={v.image.url} alt="" /> : <PlusIcon width={14} height={14} />}
                              </button>
                              {imgPickerKey === key && (
                                <div ref={imgPickerRef} className={styles.imgPickPop}>
                                  {v.image && (
                                    <button type="button" className={styles.imgPickNone}
                                      onClick={() => { updateVariant(key, 'image', null); setImgPickerKey(null); }}>Remove image</button>
                                  )}
                                  {form.images.map((img) => (
                                    <img key={img.path} src={img.url} alt=""
                                      onClick={() => { updateVariant(key, 'image', img); setImgPickerKey(null); }} />
                                  ))}
                                </div>
                              )}
                            </span>
                            <span className={styles.colName}>{variantLabel({ attributes: form.attributes }, v.options)}</span>
                            <span className={styles.colSku} data-label="SKU">{v.sku}</span>
                            <span className={styles.colPrice} data-label="Price">
                              <input className={styles.cellInput} type="number" min="0" value={v.price}
                                onChange={(e) => updateVariant(key, 'price', e.target.value)} placeholder="₹0" />
                            </span>
                            <span className={styles.colPrice} data-label="Selling price">
                              <input className={styles.cellInput} type="number" min="0" value={v.sellingPrice}
                                onChange={(e) => updateVariant(key, 'sellingPrice', e.target.value)} placeholder="Same as price" />
                            </span>
                            <span className={styles.colStock} data-label="Stock">
                              <input className={`${styles.cellInput} ${zero ? styles.outOfStock : ''}`} type="number" min="0" value={v.stock}
                                onChange={(e) => updateVariant(key, 'stock', e.target.value)} />
                            </span>
                            <span className={styles.colShow} data-label="Show">
                              <button type="button" className={`${styles.switch} ${v.show !== false ? styles.switchOn : ''}`}
                                aria-label="Show on the website" onClick={() => updateVariant(key, 'show', v.show === false)}><i /></button>
                            </span>
                            <span className={styles.colActions}>
                              <button type="button" className={styles.iconAction} aria-label="Delete variant" onClick={() => removeVariant(key)}>
                                <TrashIcon width={16} height={16} />
                              </button>
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    <p className={styles.variantsNote}>
                      Showing {shown.length} of {form.variants.length} variants{matrix ? ` (${matrix})` : ''}
                      {form.variants.length > PREVIEW_ROWS && (
                        <button type="button" onClick={() => setShowAll((v) => !v)}
                          style={{ marginLeft: 8, fontWeight: 700, textDecoration: 'underline', background: 'none', border: 0 }}>
                          {showAll ? 'Show fewer' : 'Show all'}
                        </button>
                      )}
                    </p>
                    <p className={styles.variantsNote}>Hidden variants stay in stock but don’t show on the website.</p>
                  </>
                )}
              </div>
            )}

          </div>
        </div>
      </form>

      {sheet?.kind === 'attribute' && (
        <AttributeSheet
          title="Add attribute"
          placeholder="e.g. Size"
          hint="Separate several with commas. Each attribute gets its own row of values below."
          chips={form.attributes.map((a) => a.name)}
          onRemoveChip={removeAttribute}
          onSave={addAttribute}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet?.kind === 'values' && (
        <AttributeSheet
          title={`Add ${sheet.attribute}`}
          placeholder={`e.g. ${isColourAttribute(sheet.attribute) ? 'Gold' : 'XL'}`}
          hint="Separate several with commas."
          swatches={isColourAttribute(sheet.attribute)}
          chips={form.attributes.find((a) => a.name === sheet.attribute)?.values ?? []}
          onRemoveChip={(value) => removeValue(sheet.attribute, value)}
          onSave={(values) => addValues(sheet.attribute, values)}
          onClose={() => setSheet(null)}
        />
      )}
      {imageSheet && (
        <ImageSheet
          title={imageSheet === 'bulk' ? 'Variant image' : 'Product image'}
          uploading={uploading}
          current={form.images[0] ?? null}
          onUpload={pickImage}
          onRemove={form.images[0] ? removeCommonImage : undefined}
          onClose={() => setImageSheet(null)}
        />
      )}
    </>
  );
}

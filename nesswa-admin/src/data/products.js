export const SIZE_PRESETS = ['Sachet', '50g', '100g', '200g', '250g', '500g', '1kg', 'Pack'];

export const inr = (n) => `₹${Number(n ?? 0).toLocaleString('en-IN')}`;

// Categories are free-text, admin-defined labels (same idea as tags) rather than a fixed list —
// this slug is only how one of those labels appears in a /shop/:category URL.
export const categorySlug = (name) => String(name).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

// The category list shown in admin tabs, the shop filter sidebar and the home page is not stored
// anywhere of its own — it's derived from whatever categories the current products actually carry,
// so a category that no product uses any more simply stops appearing.
export function deriveCategories(products) {
  const byslug = new Map();
  for (const p of products ?? []) {
    for (const name of p.categories ?? []) {
      const slug = categorySlug(name);
      if (!slug) continue;
      const entry = byslug.get(slug) ?? { slug, name, count: 0 };
      entry.count += 1;
      byslug.set(slug, entry);
    }
  }
  return [...byslug.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

// Swatch colours for colour-type attribute values, shared by the admin form and the product page.
export const SWATCH = {
  Gold: '#d4af37', Copper: '#b87333', Silver: '#c8c8c8', 'Light Blue': '#a9c9ee', 'Light Green': '#b5e0b8',
  'Onion Pink': '#e8a8b0', Black: '#111111', White: '#ffffff', Navy: '#1f2a52', Grey: '#8c8c8c', Cream: '#f1e6cc',
  Maroon: '#6d1a2a', Olive: '#6b7a3a', Royal: '#2a4fd6', Blue: '#2f64c4', Red: '#c4302b', Green: '#2e8b57', Sky: '#9fd0ee',
};
export const swatchFor = (name) => SWATCH[name] ?? '#cfcac0';

export const isSizeAttribute = (name) => /^sizes?$/i.test(String(name).trim());
export const isColourAttribute = (name) => /^colou?rs?$/i.test(String(name).trim());

// ---------------------------------------------------------------- attributes & variants
//
// A product with variants carries its own attribute list — nothing is hardcoded, the admin adds
// whichever attributes the product needs from /admin/products:
//
//   attributes: [{ name: 'Colour', values: ['Gold', 'Copper'] }, { name: 'Size', values: ['L', 'XL'] }]
//   variants:   [{ options: { Colour: 'Gold', Size: 'L' }, sku, price, stock, show }, …]
//
// One variant per combination of values, so `variants.length` is the product of the value counts.

// Values read best with the size last ("Mango · 200g", NW-PCK-MNG-200G), and Track order / Exchange rely
// on the size being the final part of a variant label, so size always sorts to the end.
export function orderedOptions(product, options) {
  const names = (product?.attributes ?? []).map((a) => a.name).filter((n) => n in (options ?? {}));
  const extra = Object.keys(options ?? {}).filter((n) => !names.includes(n));
  return [...names, ...extra]
    .sort((a, b) => Number(isSizeAttribute(a)) - Number(isSizeAttribute(b)))
    .map((name) => [name, options[name]]);
}

export const variantLabel = (product, options) => orderedOptions(product, options).map(([, v]) => v).join(' · ');

// Stable identity for a combination, used to match cart lines and variant rows.
export const optionsKey = (options) => Object.keys(options ?? {}).sort().map((k) => `${k}=${options[k]}`).join('|');

const STOPWORDS = new Set(['and', '&', 'the', 'of']);

// Short, stable product/category code used in generated SKUs — "Ghee & Gravy" -> "GG".
export function categoryCode(label = '') {
  const words = String(label).split(/\s+/).filter((w) => w && !STOPWORDS.has(w.toLowerCase()));
  const code = (words.length ? words : [String(label)]).map((w) => w[0]).join('').toUpperCase().replace(/[^A-Z]/g, '');
  return (code || 'NW').slice(0, 3);
}

// Short code for a non-size attribute value — "Light Blue" -> "LBL", "Copper" -> "CPR". (Size
// values are used as-is in makeSku(); they're short already and reading as "L", "XL" matters.)
export function valueCode(name = '') {
  const clean = String(name).trim();
  const words = clean.split(/\s+/);
  const consonants = (s) => s.toUpperCase().replace(/[^A-Z]/g, '').split('').filter((c, i, a) => !'AEIOU'.includes(c) && c !== a[i - 1]);
  let letters = words.length > 1 ? [words[0][0]?.toUpperCase(), ...consonants(words.slice(1).join(''))].filter(Boolean) : consonants(clean);
  letters = letters.slice(0, 3);
  if (letters.length < 3) {
    for (const c of clean.toUpperCase().replace(/[^A-Z0-9]/g, '').split('')) {
      if (letters.length >= 3) break;
      if (!letters.includes(c)) letters.push(c);
    }
  }
  while (letters.length < 3) letters.push('X');
  return letters.join('');
}

export function makeSku(categoryLabel, product, options) {
  const parts = orderedOptions(product, options).map(([name, value]) => (isSizeAttribute(name) ? String(value).toUpperCase() : valueCode(value)));
  return ['NW', categoryCode(categoryLabel), ...parts].join('-');
}

export function findVariant(product, options) {
  if (!product?.variants || !options) return null;
  const key = optionsKey(options);
  return product.variants.find((v) => optionsKey(v.options) === key) ?? null;
}

// Price for a specific combination, or the product's own price (single products, or a variant
// product before every attribute has been chosen).
export function variantPrice(product, options) {
  if (product?.productType === 'variant' && options) {
    const v = findVariant(product, options);
    if (v) {
      if (v.sellingPrice != null && v.sellingPrice !== '' && Number.isFinite(Number(v.sellingPrice))) return Number(v.sellingPrice);
      if (Number.isFinite(Number(v.price))) return Number(v.price);
    }
  }
  return Number(product?.price) || 0;
}

export const variantInStock = (v) => Boolean(v) && v.show !== false && (Number(v.stock) || 0) > 0;

// Every combination of the attribute values, in the order the attributes are listed.
export function buildCombinations(attributes) {
  const usable = (attributes ?? []).filter((a) => a.name && (a.values ?? []).length > 0);
  if (!usable.length) return [];
  return usable.reduce(
    (acc, attr) => acc.flatMap((combo) => attr.values.map((value) => ({ ...combo, [attr.name]: value }))),
    [{}],
  );
}

// ---------------------------------------------------------------- normalisation

// Products saved before attributes were user-defined used fixed `sizes`/`colors` arrays, and the
// oldest ones had no variant matrix at all. Both still render, so nothing in the catalogue has to
// be rewritten before it can be sold.
function attributesFromLegacy(raw) {
  const attrs = [];
  if (raw.colors?.length) attrs.push({ name: 'Colour', values: [...raw.colors] });
  if (raw.sizes?.length) attrs.push({ name: 'Size', values: [...raw.sizes] });
  return attrs;
}

const legacyVariantOptions = (v) => {
  if (v.options) return v.options;
  const options = {};
  if (v.color != null) options.Colour = v.color;
  if (v.size != null) options.Size = v.size;
  return options;
};

// Normalises a raw product row for the storefront and the admin panel. Variant products get flat
// `price`/`sizes`/`colors`/`soldOutSizes`/`stock` fields computed on top of the attribute matrix,
// so listing, search and inventory keep working unchanged, while `attributes`/`variants` stay on
// the object for the product page and the admin form.
// Oldest rows stored one category as a slug (`category`) plus its display name (`categoryLabel`).
// Anything without a `categories` array yet still reads as that one category.
function legacyCategories(raw) {
  if (Array.isArray(raw.categories) && raw.categories.length) return raw.categories;
  if (raw.categoryLabel) return [raw.categoryLabel];
  if (raw.category) return [raw.category];
  return [];
}

export const rowToProduct = (row) => ({
  ...row.data,
  id: row.id,
  slug: row.slug,
  active: row.active,
  category: row.category,
  bestSeller: row.best_seller,
  createdAt: row.created_at,
});

export function normalizeProduct(raw) {
  if (!raw) return raw;
  const categories = legacyCategories(raw);
  const base = {
    images: [], tags: [], bestSeller: false, ...raw,
    categories, category: categories[0] ?? '', categoryLabel: categories.join(', '),
  };

  if (base.productType === 'single') {
    return { ...base, attributes: [], variants: [], sizes: [], colors: [], soldOutSizes: [], stock: { Stock: Number(base.stock) || 0 } };
  }

  if (base.productType === 'variant') {
    const attributes = base.attributes?.length ? base.attributes : attributesFromLegacy(base);
    const variants = (base.variants ?? []).map((v) => ({ ...v, options: legacyVariantOptions(v) }));
    const visible = variants.filter((v) => v.show !== false);

    const sizeAttr = attributes.find((a) => isSizeAttribute(a.name));
    const colourAttr = attributes.find((a) => isColourAttribute(a.name));
    const sizes = sizeAttr?.values ?? [];
    const colors = colourAttr?.values ?? [];

    const stock = {};
    let minPrice = null;
    for (const v of visible) {
      const price = Number(v.price);
      if (Number.isFinite(price)) minPrice = minPrice === null ? price : Math.min(minPrice, price);
    }
    if (sizes.length) {
      for (const s of sizes) {
        stock[s] = visible
          .filter((v) => v.options[sizeAttr.name] === s)
          .reduce((n, v) => n + (Number(v.stock) || 0), 0);
      }
    } else {
      stock.Stock = visible.reduce((n, v) => n + (Number(v.stock) || 0), 0);
    }
    const soldOutSizes = sizes.filter((s) => (stock[s] ?? 0) <= 0);

    return {
      ...base,
      attributes,
      variants,
      price: minPrice ?? (Number(base.price) || 0),
      sizes,
      colors,
      soldOutSizes,
      stock,
    };
  }

  // Oldest shape: flat sizes/colors with per-size stock and no variant matrix.
  return { ...base, attributes: attributesFromLegacy(base), variants: [] };
}

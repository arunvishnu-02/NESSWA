import { createContext, useContext, useMemo } from 'react';
import { rowToProduct, useLiveRows } from '../services/db';
import { normalizeProduct } from '../data/products';

const ProductsContext = createContext(null);

// The live catalogue from Supabase, as the website shows it: drafts (active: false) are left out.
// /admin/products uses useAdminProducts for the unfiltered list.
export function ProductsProvider({ children }) {
  const { rows, loading, error } = useLiveRows('products', { column: 'created_at' });

  const products = useMemo(
    () => rows.map(rowToProduct).map(normalizeProduct).filter((p) => p.active !== false),
    [rows],
  );

  const value = useMemo(() => ({
    products,
    loading,
    error,
    byId: (id) => products.find((p) => p.id === id),
    bySlug: (slug) => products.find((p) => p.slug === slug),
  }), [products, loading, error]);

  return <ProductsContext.Provider value={value}>{children}</ProductsContext.Provider>;
}

export const useProducts = () => useContext(ProductsContext);

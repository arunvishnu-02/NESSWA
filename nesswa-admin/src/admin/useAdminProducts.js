import { useMemo } from 'react';
import { rowToProduct, useLiveRows } from '../services/db';
import { normalizeProduct } from '../data/products';

// Every product, including drafts hidden from the storefront (active: false) — unlike
// context/ProductsContext, which only exposes what shoppers should see.
export default function useAdminProducts() {
  const { rows, loading } = useLiveRows('products', { column: 'created_at', ascending: false });
  const products = useMemo(() => rows.map((r) => normalizeProduct(rowToProduct(r))), [rows]);
  return { products, loading };
}

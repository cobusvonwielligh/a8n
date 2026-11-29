import { useEffect, useState } from 'react';
import { fetchProducts } from '../api/products.api';
import type { Product } from '../types/product';

export function useProducts(category?: string): { products: Product[]; loading: boolean } {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => { fetchProducts(category).then((p) => { setProducts(p); setLoading(false); }); }, [category]);
  return { products, loading };
}

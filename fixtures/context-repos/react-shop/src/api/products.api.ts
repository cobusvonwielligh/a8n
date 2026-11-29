import { apiFetch } from './client';
import type { Product } from '../types/product';

export function fetchProducts(category?: string): Promise<Product[]> {
  return apiFetch<Product[]>('/products' + (category ? '?category=' + category : ''));
}

export function fetchProduct(id: string): Promise<Product> {
  return apiFetch<Product>('/products/' + id);
}

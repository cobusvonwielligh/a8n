import { useProducts } from '../hooks/useProducts';
import { ProductCard } from './ProductCard';

export function ProductList({ category }: { category?: string }) {
  const { products, loading } = useProducts(category);
  if (loading) return <p>Loading</p>;
  return <ul>{products.map((p) => <li key={p.id}><ProductCard product={p} /></li>)}</ul>;
}

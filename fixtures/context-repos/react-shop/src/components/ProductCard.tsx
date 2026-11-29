import type { Product } from '../types/product';
import { formatPrice } from '../utils/currency';
import { useCartStore } from '../stores/cart.store';
import { trackEvent } from '../analytics/track';

export function ProductCard({ product }: { product: Product }) {
  const addItem = useCartStore((s) => s.addItem);
  return <button onClick={() => { addItem(product); trackEvent({ name: 'add', productId: product.id }); }}>{product.title} {formatPrice(product.priceCents)}</button>;
}
